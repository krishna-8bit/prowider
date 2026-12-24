import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/db.js';
import Service from '../src/models/Service.js';
import Provider from '../src/models/Provider.js';
import AllocationCursor from '../src/models/AllocationCursor.js';
import { currentQuotaMonth } from '../src/utils/month.js';

async function seed() {
  await connectDatabase();
  const serviceDefinitions = [
    { code: 'SERVICE_1', name: 'Service 1' },
    { code: 'SERVICE_2', name: 'Service 2' },
    { code: 'SERVICE_3', name: 'Service 3' }
  ];

  const services = {};
  for (const definition of serviceDefinitions) {
    services[definition.code] = await Service.findOneAndUpdate(
      { code: definition.code },
      { $set: definition },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const providerDefinitions = [
    { providerNumber: 1, services: ['SERVICE_1', 'SERVICE_3'] },
    { providerNumber: 2, services: ['SERVICE_1', 'SERVICE_3'] },
    { providerNumber: 3, services: ['SERVICE_1', 'SERVICE_3'] },
    { providerNumber: 4, services: ['SERVICE_1', 'SERVICE_3'] },
    { providerNumber: 5, services: ['SERVICE_2', 'SERVICE_3'] },
    { providerNumber: 6, services: ['SERVICE_2', 'SERVICE_3'] },
    { providerNumber: 7, services: ['SERVICE_2', 'SERVICE_3'] },
    { providerNumber: 8, services: ['SERVICE_2', 'SERVICE_3'] }
  ];

  for (const definition of providerDefinitions) {
    await Provider.findOneAndUpdate(
      { providerNumber: definition.providerNumber },
      {
        $setOnInsert: {
          name: `Provider ${definition.providerNumber}`,
          email: `provider${definition.providerNumber}@example.com`,
          quotaLimit: 10,
          monthlyUsage: 0,
          quotaMonth: currentQuotaMonth(),
          isActive: true,
          subscriptionStatus: 'inactive'
        },
        $set: { services: definition.services.map((code) => services[code]._id) }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  for (const service of Object.values(services)) {
    await AllocationCursor.findOneAndUpdate(
      { service: service._id },
      { $setOnInsert: { nextIndex: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  console.log('Seed complete: 3 services, 8 providers and 3 allocation cursors.');
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
