import { createAdminClient } from '@/lib/supabase/admin';

export const DEMO_ACCOUNTS = {
  cmo: {
    email: 'cmo@jaipurhealth.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Dr. Arvind Rathore (Super Admin & Coordinator)',
    role: 'super_admin' as const,
    roles: ['super_admin', 'network_coordinator'] as const,
    facilityCode: null as string | null,
  },
  super_admin: {
    email: 'cmo@jaipurhealth.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Dr. Arvind Rathore (Super Admin & Coordinator)',
    role: 'super_admin' as const,
    roles: ['super_admin', 'network_coordinator'] as const,
    facilityCode: null as string | null,
  },
  hospital_admin: {
    email: 'admin@smsjaipur.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Dr. Kavita Joshi (SMS Hospital Admin)',
    role: 'hospital_admin' as const,
    roles: ['hospital_admin'] as const,
    facilityCode: 'HFR-RJ-001',
  },
  pharmacist: {
    email: 'pharmacist@bagruphc.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Meera Sharma (Bagru PHC Pharmacist)',
    role: 'pharmacist' as const,
    roles: ['pharmacist'] as const,
    facilityCode: 'HFR-RJ-003',
  },
  local_pharmacist: {
    email: 'pharmacy@malviyanagar.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Rohan Gupta (Malviya Nagar Local Pharmacy)',
    role: 'pharmacist' as const,
    roles: ['pharmacist'] as const,
    facilityCode: 'HFR-RJ-007',
  },
  procurement_officer: {
    email: 'procurement@jaipurhealth.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Vikram Singh (District Procurement Officer)',
    role: 'procurement_officer' as const,
    roles: ['procurement_officer'] as const,
    facilityCode: null as string | null,
  },
  network_coordinator: {
    email: 'coordinator@jaipurhealth.in',
    password: 'AushadhiDemo@2026',
    fullName: 'Dr. Neha Kapoor (Network Coordinator)',
    role: 'network_coordinator' as const,
    roles: ['network_coordinator'] as const,
    facilityCode: null as string | null,
  },
};

function isoDaysFromNow(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function seedJaipurNetwork(options?: { resetExisting?: boolean }) {
  const resetExisting = options?.resetExisting ?? true;
  const admin = createAdminClient();

  if (resetExisting) {
    // Delete in FK-safe order
    await admin.from('audit_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await admin.from('transfer_orders').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await admin.from('consumption_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await admin.from('inventory_batches').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await admin.from('facilities').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await admin.from('medicines').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  }

  // 1. Seed 5 Jaipur Facilities
  const facilitySeeds = [
    {
      hfr_code: 'HFR-RJ-001',
      name: 'SMS District Hospital',
      type: 'district_hospital',
      district: 'Jaipur',
      lat: 26.9025,
      lng: 75.8147,
      has_cold_chain: true,
    },
    {
      hfr_code: 'HFR-RJ-002',
      name: 'Sanganer CHC',
      type: 'chc',
      district: 'Jaipur',
      lat: 26.8206,
      lng: 75.7885,
      has_cold_chain: true,
    },
    {
      hfr_code: 'HFR-RJ-003',
      name: 'Bagru PHC',
      type: 'phc',
      district: 'Jaipur',
      lat: 26.8136,
      lng: 75.5453,
      has_cold_chain: false,
    },
    {
      hfr_code: 'HFR-RJ-004',
      name: 'Chomu PHC',
      type: 'phc',
      district: 'Jaipur',
      lat: 27.1636,
      lng: 75.7212,
      has_cold_chain: true,
    },
    {
      hfr_code: 'HFR-RJ-005',
      name: 'Central Drug Warehouse',
      type: 'warehouse',
      district: 'Jaipur',
      lat: 26.9389,
      lng: 75.7867,
      has_cold_chain: true,
    },
    {
      hfr_code: 'HFR-RJ-006',
      name: 'Bapu Nagar Jan Aushadhi Kendra',
      type: 'jan_aushadhi',
      district: 'Jaipur',
      lat: 26.8794,
      lng: 75.8026,
      has_cold_chain: false,
    },
    {
      hfr_code: 'HFR-RJ-007',
      name: 'Malviya Nagar Local Pharmacy',
      type: 'local_pharmacy',
      district: 'Jaipur',
      lat: 26.8549,
      lng: 75.8243,
      has_cold_chain: true,
    },
  ];

  const { data: facilities, error: facErr } = await admin
    .from('facilities')
    .upsert(facilitySeeds, { onConflict: 'hfr_code' })
    .select('*');

  if (facErr || !facilities) {
    throw new Error(`Failed to seed facilities: ${facErr?.message}`);
  }

  const facByCode = new Map(facilities.map((f) => [f.hfr_code, f]));

  // 2. Seed 5 Essential Medicines
  const medicineSeeds = [
    {
      name: 'Insulin Glargine',
      category: 'Endocrine / Cold-Chain',
      requires_cold_chain: true,
      unit_cost_inr: 480,
      supplier_lead_time_days: 7,
    },
    {
      name: 'Amoxicillin 500mg',
      category: 'Antibiotic',
      requires_cold_chain: false,
      unit_cost_inr: 12,
      supplier_lead_time_days: 5,
    },
    {
      name: 'ORS Packets',
      category: 'Hydration / Diarrheal',
      requires_cold_chain: false,
      unit_cost_inr: 18,
      supplier_lead_time_days: 4,
    },
    {
      name: 'Paracetamol 500mg',
      category: 'Antipyretic',
      requires_cold_chain: false,
      unit_cost_inr: 4,
      supplier_lead_time_days: 4,
    },
    {
      name: 'Ceftriaxone Injection',
      category: 'Critical Antibiotic / Cold-Chain',
      requires_cold_chain: true,
      unit_cost_inr: 145,
      supplier_lead_time_days: 8,
    },
  ];

  const { data: medicines, error: medErr } = await admin
    .from('medicines')
    .upsert(medicineSeeds, { onConflict: 'name' })
    .select('*');

  if (medErr || !medicines) {
    throw new Error(`Failed to seed medicines: ${medErr?.message}`);
  }

  const medByName = new Map(medicines.map((m) => [m.name, m]));

  // 3. Seed Realistic Batch-Level Inventory (Deliberate Shortages & Near-Expiry Surpluses)
  const batchSeeds = [
    // SMS District Hospital (HFR-RJ-001) - healthy + near-expiry Paracetamol surplus
    {
      facility_id: facByCode.get('HFR-RJ-001')!.id,
      medicine_id: medByName.get('Insulin Glargine')!.id,
      batch_number: 'INS-SMS-2601',
      quantity: 320,
      expiry_date: isoDaysFromNow(140),
    },
    {
      facility_id: facByCode.get('HFR-RJ-001')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-SMS-2602',
      quantity: 2200,
      expiry_date: isoDaysFromNow(180),
    },
    {
      facility_id: facByCode.get('HFR-RJ-001')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-SMS-2603',
      quantity: 1400,
      expiry_date: isoDaysFromNow(120),
    },
    {
      facility_id: facByCode.get('HFR-RJ-001')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-SMS-EXP',
      quantity: 4500,
      expiry_date: isoDaysFromNow(20), // Near-expiry surplus!
    },
    {
      facility_id: facByCode.get('HFR-RJ-001')!.id,
      medicine_id: medByName.get('Ceftriaxone Injection')!.id,
      batch_number: 'CEF-SMS-2604',
      quantity: 420,
      expiry_date: isoDaysFromNow(150),
    },

    // Sanganer CHC (HFR-RJ-002) - CRITICAL in Insulin Glargine & Ceftriaxone
    {
      facility_id: facByCode.get('HFR-RJ-002')!.id,
      medicine_id: medByName.get('Insulin Glargine')!.id,
      batch_number: 'INS-SNG-2601',
      quantity: 28, // ~2.5 days of stock -> CRITICAL
      expiry_date: isoDaysFromNow(95),
    },
    {
      facility_id: facByCode.get('HFR-RJ-002')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-SNG-2602',
      quantity: 950,
      expiry_date: isoDaysFromNow(160),
    },
    {
      facility_id: facByCode.get('HFR-RJ-002')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-SNG-2603',
      quantity: 620,
      expiry_date: isoDaysFromNow(130),
    },
    {
      facility_id: facByCode.get('HFR-RJ-002')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-SNG-2604',
      quantity: 1200,
      expiry_date: isoDaysFromNow(190),
    },
    {
      facility_id: facByCode.get('HFR-RJ-002')!.id,
      medicine_id: medByName.get('Ceftriaxone Injection')!.id,
      batch_number: 'CEF-SNG-2605',
      quantity: 45, // ~3.5 days of stock -> CRITICAL
      expiry_date: isoDaysFromNow(110),
    },

    // Bagru PHC (HFR-RJ-003, no cold-chain) - CRITICAL in ORS, Amoxicillin, Paracetamol
    {
      facility_id: facByCode.get('HFR-RJ-003')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-BGR-2601',
      quantity: 90, // ~2.5 days -> CRITICAL
      expiry_date: isoDaysFromNow(90),
    },
    {
      facility_id: facByCode.get('HFR-RJ-003')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-BGR-2602',
      quantity: 75, // ~2 days -> CRITICAL
      expiry_date: isoDaysFromNow(100),
    },
    {
      facility_id: facByCode.get('HFR-RJ-003')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-BGR-2603',
      quantity: 180, // ~3.5 days -> CRITICAL
      expiry_date: isoDaysFromNow(110),
    },

    // Chomu PHC (HFR-RJ-004, cold-chain) - WARNING in ORS & Ceftriaxone
    {
      facility_id: facByCode.get('HFR-RJ-004')!.id,
      medicine_id: medByName.get('Insulin Glargine')!.id,
      batch_number: 'INS-CHM-2601',
      quantity: 140,
      expiry_date: isoDaysFromNow(160),
    },
    {
      facility_id: facByCode.get('HFR-RJ-004')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-CHM-2602',
      quantity: 820,
      expiry_date: isoDaysFromNow(150),
    },
    {
      facility_id: facByCode.get('HFR-RJ-004')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-CHM-2603',
      quantity: 210, // ~8 days -> WARNING
      expiry_date: isoDaysFromNow(120),
    },
    {
      facility_id: facByCode.get('HFR-RJ-004')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-CHM-2604',
      quantity: 950,
      expiry_date: isoDaysFromNow(170),
    },
    {
      facility_id: facByCode.get('HFR-RJ-004')!.id,
      medicine_id: medByName.get('Ceftriaxone Injection')!.id,
      batch_number: 'CEF-CHM-2605',
      quantity: 110, // ~12 days -> WARNING
      expiry_date: isoDaysFromNow(140),
    },

    // Central Drug Warehouse (HFR-RJ-005) - Large Surpluses + Near-Expiry FEFO Batches
    {
      facility_id: facByCode.get('HFR-RJ-005')!.id,
      medicine_id: medByName.get('Insulin Glargine')!.id,
      batch_number: 'INS-CDW-EXP',
      quantity: 420,
      expiry_date: isoDaysFromNow(28), // Near-expiry surplus
    },
    {
      facility_id: facByCode.get('HFR-RJ-005')!.id,
      medicine_id: medByName.get('Insulin Glargine')!.id,
      batch_number: 'INS-CDW-FRSH',
      quantity: 600,
      expiry_date: isoDaysFromNow(240),
    },
    {
      facility_id: facByCode.get('HFR-RJ-005')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-CDW-EXP',
      quantity: 1800,
      expiry_date: isoDaysFromNow(22), // Near-expiry surplus
    },
    {
      facility_id: facByCode.get('HFR-RJ-005')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-CDW-EXP',
      quantity: 2400,
      expiry_date: isoDaysFromNow(18), // Near-expiry surplus
    },
    {
      facility_id: facByCode.get('HFR-RJ-005')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-CDW-FRSH',
      quantity: 6500,
      expiry_date: isoDaysFromNow(260),
    },
    {
      facility_id: facByCode.get('HFR-RJ-005')!.id,
      medicine_id: medByName.get('Ceftriaxone Injection')!.id,
      batch_number: 'CEF-CDW-EXP',
      quantity: 540,
      expiry_date: isoDaysFromNow(24), // Near-expiry surplus
    },

    // Bapu Nagar Jan Aushadhi Kendra (HFR-RJ-006) - Generic surplus + near-expiry Amoxicillin
    {
      facility_id: facByCode.get('HFR-RJ-006')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-JAK-EXP',
      quantity: 1100,
      expiry_date: isoDaysFromNow(26),
    },
    {
      facility_id: facByCode.get('HFR-RJ-006')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-JAK-2601',
      quantity: 920,
      expiry_date: isoDaysFromNow(145),
    },
    {
      facility_id: facByCode.get('HFR-RJ-006')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-JAK-2602',
      quantity: 2100,
      expiry_date: isoDaysFromNow(175),
    },

    // Malviya Nagar Local Pharmacy (HFR-RJ-007, cold-chain) - CRITICAL in Insulin & Amoxicillin
    {
      facility_id: facByCode.get('HFR-RJ-007')!.id,
      medicine_id: medByName.get('Insulin Glargine')!.id,
      batch_number: 'INS-MLP-2601',
      quantity: 24, // ~2.5 days -> CRITICAL
      expiry_date: isoDaysFromNow(90),
    },
    {
      facility_id: facByCode.get('HFR-RJ-007')!.id,
      medicine_id: medByName.get('Amoxicillin 500mg')!.id,
      batch_number: 'AMX-MLP-2602',
      quantity: 110, // ~3.5 days -> CRITICAL
      expiry_date: isoDaysFromNow(105),
    },
    {
      facility_id: facByCode.get('HFR-RJ-007')!.id,
      medicine_id: medByName.get('ORS Packets')!.id,
      batch_number: 'ORS-MLP-2603',
      quantity: 480,
      expiry_date: isoDaysFromNow(135),
    },
    {
      facility_id: facByCode.get('HFR-RJ-007')!.id,
      medicine_id: medByName.get('Paracetamol 500mg')!.id,
      batch_number: 'PCM-MLP-2604',
      quantity: 880,
      expiry_date: isoDaysFromNow(160),
    },
  ];

  const { error: batchErr } = await admin
    .from('inventory_batches')
    .insert(batchSeeds);

  if (batchErr) {
    throw new Error(`Failed to seed inventory_batches: ${batchErr.message}`);
  }

  // 4. Seed 30 Days of Consumption Logs
  const baselineRates: Record<string, Record<string, number>> = {
    'HFR-RJ-001': {
      'Insulin Glargine': 12,
      'Amoxicillin 500mg': 65,
      'ORS Packets': 45,
      'Paracetamol 500mg': 90,
      'Ceftriaxone Injection': 15,
    },
    'HFR-RJ-002': {
      'Insulin Glargine': 11,
      'Amoxicillin 500mg': 38,
      'ORS Packets': 32,
      'Paracetamol 500mg': 55,
      'Ceftriaxone Injection': 13,
    },
    'HFR-RJ-003': {
      'Insulin Glargine': 0,
      'Amoxicillin 500mg': 34,
      'ORS Packets': 38,
      'Paracetamol 500mg': 48,
      'Ceftriaxone Injection': 0,
    },
    'HFR-RJ-004': {
      'Insulin Glargine': 5,
      'Amoxicillin 500mg': 28,
      'ORS Packets': 25,
      'Paracetamol 500mg': 40,
      'Ceftriaxone Injection': 9,
    },
    'HFR-RJ-005': {
      'Insulin Glargine': 8,
      'Amoxicillin 500mg': 30,
      'ORS Packets': 25,
      'Paracetamol 500mg': 45,
      'Ceftriaxone Injection': 8,
    },
    'HFR-RJ-006': {
      'Insulin Glargine': 0,
      'Amoxicillin 500mg': 22,
      'ORS Packets': 26,
      'Paracetamol 500mg': 35,
      'Ceftriaxone Injection': 0,
    },
    'HFR-RJ-007': {
      'Insulin Glargine': 9,
      'Amoxicillin 500mg': 31,
      'ORS Packets': 24,
      'Paracetamol 500mg': 42,
      'Ceftriaxone Injection': 0,
    },
  };

  const consumptionSeeds: Array<{
    facility_id: string;
    medicine_id: string;
    date: string;
    units_consumed: number;
  }> = [];

  for (const fac of facilities) {
    const rates = baselineRates[fac.hfr_code] ?? {};
    for (const med of medicines) {
      const base = rates[med.name] ?? 0;
      if (base === 0) continue;

      for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
        // Recent 7 days have slight demand uptick at PHCs/CHCs
        const trendBoost =
          dayOffset < 7 && (fac.hfr_code === 'HFR-RJ-003' || fac.hfr_code === 'HFR-RJ-002')
            ? 1.15
            : 1.0;
        const wave = ((dayOffset * 7 + med.name.length) % 5) - 2; // deterministic -2..+2
        const units = Math.max(1, Math.round(base * trendBoost + wave));

        consumptionSeeds.push({
          facility_id: fac.id,
          medicine_id: med.id,
          date: isoDaysFromNow(-dayOffset),
          units_consumed: units,
        });
      }
    }
  }

  // Insert in chunks of 500
  for (let i = 0; i < consumptionSeeds.length; i += 500) {
    const chunk = consumptionSeeds.slice(i, i + 500);
    const { error: consErr } = await admin.from('consumption_logs').insert(chunk);
    if (consErr) {
      throw new Error(`Failed to seed consumption_logs: ${consErr.message}`);
    }
  }

  // 5. Ensure Demo Auth Accounts Exist & Upsert Profiles
  const usersList = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existingByEmail = new Map(
    (usersList.data?.users ?? []).map((u) => [u.email?.toLowerCase(), u])
  );

  let cmoUserId: string | null = null;
  const uniqueAccounts = [
    DEMO_ACCOUNTS.super_admin,
    DEMO_ACCOUNTS.hospital_admin,
    DEMO_ACCOUNTS.pharmacist,
    DEMO_ACCOUNTS.local_pharmacist,
    DEMO_ACCOUNTS.procurement_officer,
    DEMO_ACCOUNTS.network_coordinator,
  ];

  for (const account of uniqueAccounts) {
    const existing = existingByEmail.get(account.email.toLowerCase());
    let userId: string;

    if (existing) {
      userId = existing.id;
      await admin.auth.admin.updateUserById(userId, {
        password: account.password,
        email_confirm: true,
      });
    } else {
      const { data: created, error: createErr } =
        await admin.auth.admin.createUser({
          email: account.email,
          password: account.password,
          email_confirm: true,
          user_metadata: {
            full_name: account.fullName,
            role: account.role,
            roles: [...account.roles],
          },
        });
      if (createErr || !created.user) {
        throw new Error(
          `Failed to create demo user ${account.email}: ${createErr?.message}`
        );
      }
      userId = created.user.id;
    }

    if (account.role === 'super_admin') {
      cmoUserId = userId;
    }

    const assignedFacilityId = account.facilityCode
      ? (facByCode.get(account.facilityCode)?.id ?? null)
      : null;

    const { error: profErr } = await admin.from('profiles').upsert(
      {
        id: userId,
        email: account.email,
        full_name: account.fullName,
        role: account.role,
        roles: [...account.roles],
        facility_id: assignedFacilityId,
      },
      { onConflict: 'id' }
    );

    if (profErr) {
      // Fallback if 002 migration hasn't been applied yet
      const { error: legacyErr } = await admin.from('profiles').upsert(
        {
          id: userId,
          email: account.email,
          full_name: account.fullName,
          role: account.role === 'super_admin' ? 'cmo' : 'pharmacist',
          facility_id: assignedFacilityId,
        },
        { onConflict: 'id' }
      );
      if (legacyErr) {
        throw new Error(`Failed to upsert profile: ${legacyErr.message}`);
      }
    }
  }

  // Seed initial notifications (if table exists)
  const bagruId = facByCode.get('HFR-RJ-003')!.id;
  const malviyaId = facByCode.get('HFR-RJ-007')!.id;
  await admin.from('notifications').insert([
    {
      recipient_role: 'pharmacist',
      facility_id: bagruId,
      severity: 'critical',
      title: 'Critical Stockout Predicted: ORS Packets',
      message: 'Bagru PHC has ~2 days of ORS Packets remaining. Redistribution from Central Drug Warehouse recommended.',
    },
    {
      recipient_role: 'pharmacist',
      facility_id: malviyaId,
      severity: 'critical',
      title: 'Critical Cold-Chain Alert: Insulin Glargine',
      message: 'Malviya Nagar Local Pharmacy has ~2.5 days of Insulin Glargine remaining.',
    },
    {
      recipient_role: 'network_coordinator',
      facility_id: null,
      severity: 'warning',
      title: 'FEFO Expiry Wastage Risk Detected',
      message: 'Near-expiry surpluses detected at Central Drug Warehouse and SMS District Hospital.',
    },
  ]);

  // 6. Seed Initial Audit Log Entry
  await admin.from('audit_logs').insert({
    actor_id: cmoUserId,
    actor_role: 'cmo',
    action: 'SEED_NETWORK_DATA',
    entity_type: 'network',
    entity_id: 'jaipur-district-health-network',
    metadata: {
      facilities_count: facilities.length,
      medicines_count: medicines.length,
      batches_count: batchSeeds.length,
      dpdp_compliant: true,
    },
  });

  return {
    facilitiesCount: facilities.length,
    medicinesCount: medicines.length,
    batchesCount: batchSeeds.length,
    consumptionLogsCount: consumptionSeeds.length,
  };
}
