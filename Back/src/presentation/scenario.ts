import type { SyncV1ProjectionType, UserRole } from "@prisma/client";

export const DATASET = "limoncitos-temporadas-v1";
export const EMAIL_DOMAIN = "agrocuentas.limoncitos";
export const TENANT_NAME = "Sindicato Agrario Limoncitos";
export const DAY_MS = 86_400_000;
export const SEASON_DAYS = 90;
export const seasons = [
  { key: "Invierno", startMonth: 5, definition: "Ventana agrícola de 90 días que comienza el 1 de junio." },
  { key: "Verano", startMonth: 11, definition: "Ventana agrícola de 90 días que comienza el 1 de diciembre." },
] as const;
type Season = typeof seasons[number]["key"];

const people = [
  ["Antonia Salas", "administracion", "ADMINISTRADOR"],
  ["Ramiro Cárdenas", "directiva.uno", "DIRECTIVA"],
  ["Beatriz Célleri", "directiva.dos", "DIRECTIVA"],
  ["Marcos Cárdenas", "marcos.cardenas", "AGRICULTOR"],
  ["Érika Vargas", "erika.vargas", "AGRICULTOR"],
  ["Pedro Tórrez", "pedro.torrez", "AGRICULTOR"],
  ["Lorena Gutiérrez", "lorena.gutierrez", "AGRICULTOR"],
  ["Alberto Rocha", "alberto.rocha", "AGRICULTOR"],
  ["Rosa Mercado", "rosa.mercado", "AGRICULTOR"],
  ["Felipe Pantoja", "felipe.pantoja", "AGRICULTOR"],
  ["Cecilia Suárez", "cecilia.suarez", "AGRICULTOR"],
  ["Óscar Valencia", "oscar.valencia", "AGRICULTOR"],
  ["Norma Rivas", "norma.rivas", "AGRICULTOR"],
  ["Miguel Rocha", "miguel.rocha", "AGRICULTOR"],
  ["Elisa Cardozo", "elisa.cardozo", "AGRICULTOR"],
  ["Ángel Céspedes", "angel.cespedes", "AGRICULTOR"],
  ["Mónica Roca", "monica.roca", "AGRICULTOR"],
  ["Diego Melgar", "diego.melgar", "AGRICULTOR"],
  ["Gloria Parada", "gloria.parada", "AGRICULTOR"],
  ["David Molina", "david.molina", "AGRICULTOR"],
  ["Natalia Arteaga", "natalia.arteaga", "AGRICULTOR"],
  ["Jorge Ricaldi", "jorge.ricaldi", "AGRICULTOR"],
  ["Paula Ugarte", "paula.ugarte", "AGRICULTOR"],
  ["José Vaca", "jose.vaca", "AGRICULTOR"],
  ["Sara Aguilera", "sara.aguilera", "AGRICULTOR"],
  ["Bruno Montenegro", "bruno.montenegro", "AGRICULTOR"],
  ["Lucía Soliz", "lucia.soliz", "AGRICULTOR"],
] as const satisfies ReadonlyArray<readonly [string, string, UserRole]>;

export const accounts = people.map(([name, address, role]) => ({ name, email: `${address}@${EMAIL_DOMAIN}`, role }));
export const mobileAccount = accounts.at(-1)!;

const catalog = [
  ["Fertilizante foliar equilibrado", "Nutrición foliar", "L"],
  ["Sulfato de potasio soluble", "Nutrición mineral", "KG"],
  ["Aceite agrícola mineral", "Coadyuvante", "L"],
  ["Corrector líquido de calcio", "Nutrición foliar", "L"],
  ["Quelato de hierro soluble", "Micronutrientes", "KG"],
  ["Humato de potasio granulado", "Enmiendas", "KG"],
  ["Extracto de algas", "Bioestimulante", "L"],
  ["Azufre mojable", "Protección vegetal", "KG"],
  ["Jabón potásico agrícola", "Protección vegetal", "L"],
  ["Surfactante no iónico", "Coadyuvante", "L"],
  ["Sulfato de magnesio cristalino", "Nutrición mineral", "KG"],
  ["Acondicionador de agua agrícola", "Coadyuvante", "L"],
  ["Mezcla soluble de micronutrientes", "Micronutrientes", "KG"],
  ["Enmienda cálcica granulada", "Enmiendas", "KG"],
  ["Fertilizante líquido de arranque", "Nutrición foliar", "L"],
] as const;

export const products = catalog.map(([name, category, unit]) => ({ name, category, unit, baseUnit: unit === "L" ? "ML" as const : "G" as const }));

export function daysFrom(day: Date, days: number): Date {
  return new Date(day.getTime() + days * DAY_MS);
}

export function campaignPeriods(reference: Date) {
  const latestStart = reference.getUTCMonth() === 11 ? reference.getUTCFullYear() : reference.getUTCFullYear() - 1;
  return Array.from({ length: 5 }, (_, yearIndex) => {
    const year = latestStart - (4 - yearIndex);
    return seasons.map(({ key, startMonth }) => {
      const startDate = new Date(Date.UTC(year, startMonth, 1, 12));
      return {
        name: `Campaña ${key} ${year}`,
        season: key,
        yearIndex,
        startDate,
        estimatedEndDate: daysFrom(startDate, SEASON_DAYS - 1),
        historical: key === "Invierno" || yearIndex < 4,
      };
    });
  }).flat();
}

/** Integers in mL/g. A missing spec means no operation, and an explicit zero stays a real operation. */
export function figures(campaign: number, season: Season) {
  const winter = Number(season === "Invierno");
  const rows: { farmer: number; product: number; projectionType: SyncV1ProjectionType; base: number }[] = [];
  for (let farmer = 0; farmer < 23; farmer++) {
    for (let product = 0; product < products.length; product++) {
      const alwaysComparable = product < 2 && farmer < 4 + campaign;
      const variable = product >= 5 && (product + farmer * 3 + campaign * 2 + winter * 3) % 11 === 0;
      if (alwaysComparable || variable) {
        rows.push({ farmer, product, projectionType: "CONSUMPTION_TOTAL",
          base: 1250 + ((farmer * 13 + product * 7 + winter * 5) % 19) * 250 + campaign * 400 });
      }
      if (product > 2 && (farmer * 2 + product + campaign + winter * 2) % 9 === 0) {
        rows.push({ farmer, product, projectionType: "DECLARED_NEED",
          base: 1750 + ((farmer * 7 + product * 11 + campaign * 3 + winter * 7) % 41) * 250 });
      }
    }
  }
  if (campaign !== 3) rows.push({ farmer: 0, product: 2, projectionType: "CONSUMPTION_TOTAL", base: 0 });
  if (season === "Verano" && campaign === 1) rows.push({ farmer: 0, product: 4, projectionType: "CONSUMPTION_TOTAL", base: 1750 });
  if (campaign === 4) rows.push({ farmer: 1, product: 0, projectionType: "DECLARED_NEED", base: 0 });
  return rows;
}
