import { useCallback, useMemo, useRef, useState } from 'react';
import { callError, callErrorCode, callProductsLimitMessage, fromLocalInput, MAX_CALL_PRODUCTS, toLocalInput } from './joint-purchase-call-text';
import { jointPurchaseCallsService } from '../../services/joint-purchase-calls.service';
import type { Proposal } from '../../types/collective';
import { initialPackage, packageDatum, type PackageDraft } from './call-package';
import type { JointPurchaseCallDetail } from '../../types/joint-purchase-calls';

export type Source = 'catalog' | 'proposal';

export const SOURCES: { value: Source; label: string }[] = [
  { value: 'catalog', label: 'Del catálogo' },
  { value: 'proposal', label: 'De un borrador de compra' },
];

export const MAX_NAME = 120;

export interface Errors {
  name?: string;
  deadline?: string;
  products?: string;
  packages?: Set<string>;
}

function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function useCallForm({
  campaignId,
  call,
  preset,
  onSaved,
  onManageForbidden,
}: {
  campaignId: string;
  call?: JointPurchaseCallDetail;
  preset?: { proposalId: string; productRefs: readonly string[] };
  onSaved: (saved: { id: string | null; text: string }) => void;
  onManageForbidden?: () => void;
}) {
  const editing = Boolean(call);
  const prepared = !call && preset ? preset : null;
  const initialSource: Source = call?.source_proposal_ref || prepared ? 'proposal' : 'catalog';
  const initialProposalId = call?.source_proposal_ref ?? prepared?.proposalId ?? '';
  const initialCatalogRefs = useMemo(
    () => new Set(call && !call.source_proposal_ref ? call.products.map((product) => product.product_ref) : []),
    [call],
  );
  const initialPositions = useMemo(
    () =>
      new Set(
        call?.source_proposal_ref
          ? call.products.map((product) => product.reference?.position).filter((value): value is number => typeof value === 'number')
          : [],
      ),
    [call],
  );

  const [name, setName] = useState(call?.name ?? '');
  const [deadline, setDeadline] = useState(toLocalInput(call?.deadline_at));
  const [source, setSource] = useState<Source>(initialSource);
  const [catalogRefs, setCatalogRefs] = useState<Set<string>>(() => new Set(initialCatalogRefs));
  const [proposalId, setProposalId] = useState(initialProposalId);
  const [positions, setPositions] = useState<Set<number>>(() => new Set(initialPositions));
  const [preparedBaseline, setPreparedBaseline] = useState<Set<number> | null>(null);
  const [initialPackages] = useState(() => new Map(
    call?.products.map((product) => [product.product_ref, initialPackage(product, product.base_unit)]),
  ));
  const [packages, setPackages] = useState(initialPackages);
  const setPackage = (ref: string, draft?: PackageDraft) => {
    setPackages((previous) => new Map(previous).set(ref, draft));
    setErrors((previous) => {
      if (!previous.packages?.has(ref)) return previous;
      const remaining = new Set(previous.packages);
      remaining.delete(ref);
      return { ...previous, packages: remaining.size ? remaining : undefined };
    });
  };
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [ignored, setIgnored] = useState(0);
  const presetRef = useRef(prepared);

  const showProposal = useCallback((shown: Proposal | null) => {
    setProposal(shown);
    const pending = presetRef.current;
    if (!shown || !pending || shown.proposal_ref !== pending.proposalId) return;
    presetRef.current = null;
    const wanted = new Set(pending.productRefs);
    const lines = shown.lines.filter((line) => wanted.has(line.product_ref));
    const found = new Set(lines.map((line) => line.product_ref));
    const hydrated = new Set(lines.map((line) => line.position));
    setPositions(hydrated);
    setPreparedBaseline(new Set(hydrated));
    setIgnored([...wanted].filter((ref) => !found.has(ref)).length);
  }, [setIgnored]);

  const proposalLines = proposal?.proposal_ref === proposalId && proposal.campaign.campaign_ref === campaignId ? proposal.lines : [];
  const selectedProductRefs = source === 'catalog'
    ? [...catalogRefs]
    : [...new Set(proposalLines.filter((line) => positions.has(line.position)).map((line) => line.product_ref))];
  const overLimit = selectedProductRefs.length > MAX_CALL_PRODUCTS;

  const validate = (now: number): Errors => {
    const next: Errors = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = 'Escriba el nombre de la convocatoria.';
    else if (trimmed.length > MAX_NAME) next.name = `El nombre admite hasta ${MAX_NAME} caracteres.`;
    const iso = fromLocalInput(deadline);
    if (!iso) next.deadline = 'Elija la fecha y hora límite.';
    else if (new Date(iso).getTime() <= now) next.deadline = 'La fecha límite debe ser posterior a este momento.';
    if (selectedProductRefs.length === 0) next.products = 'Elija al menos un producto.';
    else if (overLimit) next.products = callProductsLimitMessage(selectedProductRefs.length);
    const invalid = new Set(selectedProductRefs.filter((ref) => packageDatum(packages.get(ref)) === null));
    if (invalid.size) next.packages = invalid;
    return next;
  };

  const submit = async (now: number) => {
    const found = validate(now);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    const base = {
      name: name.trim(),
      deadline_at: fromLocalInput(deadline)!,
      products: selectedProductRefs.map((product_ref) => ({ product_ref, ...packageDatum(packages.get(product_ref)) })),
    };
    setBusy(true);
    try {
      if (call) {
        await jointPurchaseCallsService.update(call.call_id, { ...base, source_proposal_id: source === 'proposal' ? proposalId : null });
        onSaved({ id: call.call_id, text: 'Borrador guardado.' });
      } else {
        const created = await jointPurchaseCallsService.create({
          campaign_id: campaignId,
          ...base,
          ...(source === 'proposal' ? { source_proposal_id: proposalId } : {}),
        });
        onSaved({ id: created?.call_id ?? null, text: `Borrador «${base.name}» creado. Los agricultores todavía no lo ven: ábralo cuando esté listo.` });
      }
    } catch (err) {
      if (call && onManageForbidden && callErrorCode(err) === 'MANAGE_FORBIDDEN') {
        onManageForbidden();
        return;
      }
      setServerError(callError(err, 'No fue posible guardar el borrador.'));
      setBusy(false);
    }
  };

  const selectProposalId = (id: string) => {
    presetRef.current = null;
    setIgnored(0);
    setProposalId(id);
    setPositions(new Set());
  };

  const productsChanged = editing
    ? source !== initialSource ||
      (source === 'catalog'
        ? !sameSet(catalogRefs, initialCatalogRefs)
        : proposalId !== initialProposalId || !sameSet(positions, initialPositions))
    : prepared
      ? source !== 'proposal' ||
        proposalId !== prepared.proposalId ||
        (preparedBaseline !== null && !sameSet(positions, preparedBaseline))
      : catalogRefs.size > 0 || positions.size > 0;

  const dirty =
    name !== (call?.name ?? '') ||
    deadline !== toLocalInput(call?.deadline_at) ||
    productsChanged || selectedProductRefs.some((ref) => packages.get(ref) !== initialPackages.get(ref));

  return {
    editing,
    prepared,
    name,
    setName,
    deadline,
    setDeadline,
    source,
    setSource,
    catalogRefs,
    setCatalogRefs,
    proposalId,
    selectProposalId,
    positions,
    setPositions,
    errors,
    serverError,
    busy,
    proposal,
    showProposal,
    ignored,
    selectedProductRefs,
    packages,
    setPackage,
    overLimit,
    submit,
    dirty,
  };
}
