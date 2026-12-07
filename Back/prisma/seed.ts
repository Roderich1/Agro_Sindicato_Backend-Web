import { PrismaClient } from '@prisma/client';
import { seedBase } from './seed/seed-base';

const prisma = new PrismaClient();

async function main() {
  const { farmers, products } = await seedBase(prisma);
  console.log(`Seed de identidad, campanas y catalogo completado: ${farmers} agricultores, ${products} productos.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
