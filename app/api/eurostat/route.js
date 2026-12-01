import { NextResponse } from 'next/server';

// =====================================================
// MANUAL OVERRIDES FOR BALTIC COUNTRIES
// Update these quarterly from national statistics:
// - Estonia: https://stat.ee/en/find-statistics/statistics-theme/work-life/wages-and-labour-costs
// - Latvia: https://stat.gov.lv/en/statistics-themes/labour-market/wages
// - Lithuania: https://osp.stat.gov.lt/en/statistical-data-on-wages
// =====================================================
const BALTIC_OVERRIDES = {
  EE: {
    avgSalary: 26352,      // stat.ee - Q3 2026: €2196/month * 12
    medSalary: 21852,      // stat.ee - Q3 2026: €1821/month * 12
    source: 'Statistics Estonia',
    period: '2026-Q3',
    lastUpdated: '2026-12-01'
  },
  LV: {
    avgSalary: 22632,      // stat.gov.lv - Q2 2026: €1886/month * 12 (full-time units)
    medSalary: 18324,      // stat.gov.lv - Q2 2026: €1527/month * 12
    source: 'Central Statistical Bureau of Latvia',
    period: '2026-Q2',
    lastUpdated: '2026-12-01'
  },
  LT: {
    avgSalary: 31536,      // State Data Agency - Q2 2026: €2628/month * 12 (excl. individual enterprises)
    medSalary: 23208,      // Sodra - Q4 2025: €1934/month * 12 (latest published median)
    source: 'Statistics Lithuania',
    period: '2026-Q2',
    lastUpdated: '2026-12-01'
  }
};

// =====================================================
// MINIMUM WAGES - Monthly gross in EUR
// Fetched live from Eurostat earn_mw_cur (published each January and July).
// The monthly/annual figures below are the fallback (1 July 2026 release);
// notes and the "Collective ~" figures are always taken from here
// Note: Some countries have no statutory minimum wage; the "Collective ~" figures
// for those countries are rough estimates, not official statistics
// =====================================================
const MINIMUM_WAGES = {
  AT: { monthly: null, annual: null, note: 'Collective ~€1,850/mo', effective: 1850 },
  BE: { monthly: 2234, annual: 26808 },
  BG: { monthly: 620, annual: 7440 },
  HR: { monthly: 1050, annual: 12600 },
  CY: { monthly: 1088, annual: 13056, note: 'Since 2023' },
  CZ: { monthly: 923, annual: 11076 },
  DK: { monthly: null, annual: null, note: 'Collective ~€3,000/mo', effective: 3000 },
  EE: { monthly: 946, annual: 11352 },
  FI: { monthly: null, annual: null, note: 'Collective ~€1,800/mo', effective: 1800 },
  FR: { monthly: 1867, annual: 22404 },
  DE: { monthly: 2343, annual: 28116, note: '€13.90/hr' },
  EL: { monthly: 1073, annual: 12876 },
  HU: { monthly: 906, annual: 10872 },
  IE: { monthly: 2391, annual: 28692 },
  IT: { monthly: null, annual: null, note: 'Collective ~€1,200/mo', effective: 1200 },
  LV: { monthly: 780, annual: 9360 },
  LT: { monthly: 1153, annual: 13836 },
  LU: { monthly: 2771, annual: 33252, note: 'Highest in EU' },
  MT: { monthly: 994, annual: 11928 },
  NL: { monthly: 2338, annual: 28056 },
  PL: { monthly: 1119, annual: 13428 },
  PT: { monthly: 1073, annual: 12876 },
  RO: { monthly: 825, annual: 9900 },
  SK: { monthly: 915, annual: 10980 },
  SI: { monthly: 1482, annual: 17784 },
  ES: { monthly: 1425, annual: 17100 },
  SE: { monthly: null, annual: null, note: 'Collective ~€2,200/mo', effective: 2200 }
};

// =====================================================
// EU COUNTRY CODES (OECD uses ISO 3166-1 alpha-3)
// =====================================================
const EU_COUNTRY_MAPPING = {
  // OECD code -> Eurostat code
  AUT: 'AT', BEL: 'BE', BGR: 'BG', HRV: 'HR', CYP: 'CY',
  CZE: 'CZ', DNK: 'DK', EST: 'EE', FIN: 'FI', FRA: 'FR',
  DEU: 'DE', GRC: 'EL', HUN: 'HU', IRL: 'IE', ITA: 'IT',
  LVA: 'LV', LTU: 'LT', LUX: 'LU', MLT: 'MT', NLD: 'NL',
  POL: 'PL', PRT: 'PT', ROU: 'RO', SVK: 'SK', SVN: 'SI',
  ESP: 'ES', SWE: 'SE'
};

const EUROSTAT_TO_OECD = Object.fromEntries(
  Object.entries(EU_COUNTRY_MAPPING).map(([oecd, eu]) => [eu, oecd])
);

// Countries in OECD (not all EU members are OECD members)
const OECD_EU_MEMBERS = [
  'AUT', 'BEL', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 
  'GRC', 'HUN', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'NLD', 
  'POL', 'PRT', 'SVK', 'SVN', 'ESP', 'SWE'
];

// OECD publishes wages in EUR only for euro-area members. Every other EU country
// (non-euro OECD members and non-OECD members) is taken from Eurostat's average
// full-time adjusted salary per employee (nama_10_fte), which is in EUR for all.
// Median is not stored anywhere - it is estimated from the average in the handler

// Median-to-mean ratio of gross hourly earnings per country, from Eurostat's
// Structure of Earnings Survey 2022 (latest; next survey covers 2026):
// median earn_ses_pub2s / mean earn_ses22_13, enterprises with 10+ employees.
// Used to estimate the median salary from the average outside the Baltics.
const MEDIAN_TO_MEAN_RATIO = {
  AT: 0.881, BE: 0.884, BG: 0.730, HR: 0.836, CY: 0.725, CZ: 0.863,
  DK: 0.916, EE: 0.878, FI: 0.877, FR: 0.835, DE: 0.872, EL: 0.857,
  HU: 0.798, IE: 0.741, IT: 0.815, LV: 0.780, LT: 0.818, LU: 0.784,
  MT: 0.854, NL: 0.905, PL: 0.801, PT: 0.714, RO: 0.747, SK: 0.853,
  SI: 0.840, ES: 0.821, SE: 0.896
};
const DEFAULT_MEDIAN_TO_MEAN_RATIO = 0.82;

// =====================================================
// OECD API FUNCTIONS
// =====================================================

async function fetchOECDWages() {
  // OECD Average Annual Wages dataset
  // Documentation: https://data-explorer.oecd.org/
  const oecdCountries = OECD_EU_MEMBERS.join('+');
  
  // Key order: REF_AREA.MEASURE.UNIT_MEASURE.PAY_PERIOD.PRICE_BASE.AGGREGATION_OPERATION.SEX
  // -> annual mean wages in EUR at current prices (V). All 7 positions are required.
  const url = `https://sdmx.oecd.org/public/rest/data/OECD.ELS.SAE,DSD_EARNINGS@AV_AN_WAGE,1.0/${oecdCountries}.WG.EUR.A.V.MEAN._Z?format=jsondata&startPeriod=2020&dimensionAtObservation=AllDimensions`;
  
  console.log('Fetching OECD wages:', url);
  
  try {
    const response = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      next: { revalidate: 86400 } // Cache 24 hours
    });
    
    if (!response.ok) {
      console.error('OECD API error:', response.status);
      return null;
    }
    
    const data = await response.json();
    return parseOECDResponse(data);
  } catch (error) {
    console.error('OECD fetch error:', error);
    return null;
  }
}

function parseOECDResponse(data) {
  const results = {};
  
  try {
    if (!data?.data?.dataSets?.[0]?.observations) {
      console.log('No OECD observations found');
      return results;
    }
    
    const structure = data.data.structure || data.data.structures?.[0];
    const observations = data.data.dataSets[0].observations;
    
    // Find dimension positions
    const dimensions = structure.dimensions.observation;
    const refAreaDim = dimensions.find(d => d.id === 'REF_AREA');
    const timeDim = dimensions.find(d => d.id === 'TIME_PERIOD');
    
    if (!refAreaDim || !timeDim) {
      console.log('Missing required dimensions');
      return results;
    }
    
    const refAreaIdx = dimensions.indexOf(refAreaDim);
    const timeIdx = dimensions.indexOf(timeDim);
    
    // Parse observations
    Object.entries(observations).forEach(([key, values]) => {
      const indices = key.split(':').map(Number);
      const countryCode = refAreaDim.values[indices[refAreaIdx]]?.id;
      const year = timeDim.values[indices[timeIdx]]?.id;
      const value = values[0];
      
      if (countryCode && year && value) {
        const euCode = EU_COUNTRY_MAPPING[countryCode];
        if (euCode) {
          if (!results[euCode]) results[euCode] = {};
          results[euCode][year] = Math.round(value);
        }
      }
    });
    
    console.log('Parsed OECD data for', Object.keys(results).length, 'countries');
  } catch (e) {
    console.error('OECD parse error:', e);
  }
  
  return results;
}

// =====================================================
// EUROSTAT API FUNCTIONS (Unemployment & Employment)
// =====================================================

async function fetchEurostatUnemployment() {
  const countries = Object.values(EU_COUNTRY_MAPPING).map(c => `geo=${c}`).join('&');
  const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/une_rt_m?format=JSON&${countries}&s_adj=SA&age=TOTAL&sex=T&unit=PC_ACT&sinceTimePeriod=2020-01`;
  
  console.log('Fetching Eurostat unemployment...');
  
  try {
    const response = await fetch(url, {
      next: { revalidate: 86400 }
    });
    
    if (!response.ok) {
      console.error('Eurostat unemployment error:', response.status);
      return null;
    }
    
    return parseEurostatResponse(await response.json());
  } catch (error) {
    console.error('Eurostat unemployment fetch error:', error);
    return null;
  }
}

async function fetchEurostatSalaries() {
  const countries = Object.values(EU_COUNTRY_MAPPING).map(c => `geo=${c}`).join('&');
  const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nama_10_fte?format=JSON&${countries}&unit=EUR&sinceTimePeriod=2020`;

  console.log('Fetching Eurostat salaries...');

  try {
    const response = await fetch(url, {
      next: { revalidate: 86400 }
    });

    if (!response.ok) {
      console.error('Eurostat salary error:', response.status);
      return null;
    }

    return parseEurostatResponse(await response.json());
  } catch (error) {
    console.error('Eurostat salary fetch error:', error);
    return null;
  }
}

async function fetchEurostatMinimumWages() {
  const countries = Object.values(EU_COUNTRY_MAPPING).map(c => `geo=${c}`).join('&');
  const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/earn_mw_cur?format=JSON&${countries}&currency=EUR&sinceTimePeriod=2018-S1`;

  console.log('Fetching Eurostat minimum wages...');

  try {
    const response = await fetch(url, {
      next: { revalidate: 86400 }
    });

    if (!response.ok) {
      console.error('Eurostat minimum wage error:', response.status);
      return null;
    }

    return parseEurostatResponse(await response.json());
  } catch (error) {
    console.error('Eurostat minimum wage fetch error:', error);
    return null;
  }
}

async function fetchEurostatEmployment() {
  // Quarterly, seasonally adjusted, age 15-74 (same age group as unemployment)
  const countries = Object.values(EU_COUNTRY_MAPPING).map(c => `geo=${c}`).join('&');
  const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/lfsi_emp_q?format=JSON&${countries}&indic_em=EMP_LFS&s_adj=SA&sex=T&age=Y15-74&unit=THS_PER&sinceTimePeriod=2020-Q1`;
  
  console.log('Fetching Eurostat employment...');
  
  try {
    const response = await fetch(url, {
      next: { revalidate: 86400 }
    });
    
    if (!response.ok) {
      console.error('Eurostat employment error:', response.status);
      return null;
    }
    
    return parseEurostatResponse(await response.json());
  } catch (error) {
    console.error('Eurostat employment fetch error:', error);
    return null;
  }
}

function parseEurostatResponse(data) {
  if (!data?.value) return {};
  
  const { dimension, value, id } = data;
  const results = {};
  
  try {
    const geoIndex = dimension.geo.category.index;
    const timeIndex = dimension.time?.category?.index || {};
    // Order codes by their position index, not by object key order
    const byIndex = index => Object.keys(index).sort((a, b) => index[a] - index[b]);
    const geoKeys = byIndex(geoIndex);
    const timeKeys = byIndex(timeIndex);
    const sizes = id.map(dimId => Object.keys(dimension[dimId].category.index).length);
    
    Object.entries(value).forEach(([flatIndex, val]) => {
      const idx = parseInt(flatIndex);
      let remaining = idx;
      const indices = [];
      
      for (let i = sizes.length - 1; i >= 0; i--) {
        indices.unshift(remaining % sizes[i]);
        remaining = Math.floor(remaining / sizes[i]);
      }
      
      const geoIdx = id.indexOf('geo');
      const timeIdx = id.indexOf('time');
      const geo = geoKeys[indices[geoIdx]];
      const time = timeKeys[indices[timeIdx]] || 'latest';
      
      if (!results[geo]) results[geo] = {};
      results[geo][time] = val;
    });
  } catch (e) {
    console.error('Eurostat parse error:', e);
  }
  
  return results;
}

// =====================================================
// FALLBACK DATA (if APIs fail)
// =====================================================

const FALLBACK_DATA = {
  unemployment: {
    AT: { '2026-09': 6.3 }, BE: { '2026-09': 6 }, BG: { '2026-09': 3.4 },
    HR: { '2026-09': 4.3 }, CY: { '2026-09': 4 }, CZ: { '2026-09': 2.8 },
    DK: { '2026-09': 6.8 }, EE: { '2026-09': 8 }, FI: { '2026-10': 10.6 },
    FR: { '2026-09': 8.5 }, DE: { '2026-09': 4.1 }, EL: { '2026-09': 7.6 },
    HU: { '2026-09': 4.6 }, IE: { '2026-10': 4.8 }, IT: { '2026-09': 6.3 },
    LV: { '2026-09': 7.3 }, LT: { '2026-09': 6.2 }, LU: { '2026-09': 7.3 },
    MT: { '2026-09': 3.4 }, NL: { '2026-10': 4 }, PL: { '2026-09': 3.4 },
    PT: { '2026-09': 5.6 }, RO: { '2026-09': 6.3 }, SK: { '2026-09': 5.7 },
    SI: { '2026-09': 3.6 }, ES: { '2026-09': 10.3 }, SE: { '2026-10': 8.2 }
  },
  employment: {
    AT: { '2026-Q2': 4493 }, BE: { '2026-Q2': 5154 }, BG: { '2026-Q2': 2913 },
    HR: { '2026-Q2': 1717 }, CY: { '2026-Q2': 514 }, CZ: { '2026-Q2': 5313 },
    DK: { '2026-Q2': 3103 }, EE: { '2026-Q2': 689 }, FI: { '2026-Q2': 2568 },
    FR: { '2026-Q2': 29366 }, DE: { '2026-Q2': 42122 }, EL: { '2026-Q2': 4359 },
    HU: { '2026-Q2': 4631 }, IE: { '2026-Q2': 2817 }, IT: { '2026-Q2': 24276 },
    LV: { '2026-Q2': 882 }, LT: { '2026-Q2': 1461 }, LU: { '2026-Q2': 328 },
    MT: { '2026-Q2': 338 }, NL: { '2026-Q2': 9847 }, PL: { '2026-Q2': 17186 },
    PT: { '2026-Q2': 5363 }, RO: { '2026-Q2': 7627 }, SK: { '2026-Q2': 2591 },
    SI: { '2026-Q2': 998 }, ES: { '2026-Q2': 22671 }, SE: { '2026-Q2': 5283 }
  },
  // 2025 figures: OECD for euro-area OECD members, Eurostat nama_10_fte for the rest
  avgSalary: {
    AT: { '2025': 58754 }, BE: { '2025': 61747 }, BG: { '2025': 16201 },
    HR: { '2025': 26933 }, CY: { '2025': 29547 }, CZ: { '2025': 25755 },
    DK: { '2025': 73500 }, EE: { '2025': 27554 }, FI: { '2025': 50569 },
    FR: { '2025': 44304 }, DE: { '2025': 54840 }, EL: { '2025': 18801 },
    HU: { '2025': 20138 }, IE: { '2025': 63379 }, IT: { '2025': 34733 },
    LV: { '2025': 24685 }, LT: { '2025': 31939 }, LU: { '2025': 86017 },
    MT: { '2025': 35003 }, NL: { '2025': 61492 }, PL: { '2025': 23853 },
    PT: { '2025': 25826 }, RO: { '2025': 20818 }, SK: { '2025': 21403 },
    SI: { '2025': 37569 }, ES: { '2025': 35121 }, SE: { '2025': 49622 }
  },
  avgSalarySource: {
    BG: 'Eurostat', HR: 'Eurostat', CY: 'Eurostat', CZ: 'Eurostat', DK: 'Eurostat',
    HU: 'Eurostat', MT: 'Eurostat', PL: 'Eurostat', RO: 'Eurostat', SE: 'Eurostat'
  }
};

// =====================================================
// MAIN API HANDLER
// =====================================================

export async function GET() {
  console.log('=== EU Employment Stats API ===');
  
  // Fetch data from multiple sources in parallel
  const [oecdWages, eurostatSalaries, eurostatMinimumWages, eurostatUnemployment, eurostatEmployment] = await Promise.all([
    fetchOECDWages(),
    fetchEurostatSalaries(),
    fetchEurostatMinimumWages(),
    fetchEurostatUnemployment(),
    fetchEurostatEmployment()
  ]);
  
  // Use fetched data or fallback
  const unemploymentLive = Boolean(eurostatUnemployment && Object.keys(eurostatUnemployment).length > 0);
  const unemployment = unemploymentLive ? eurostatUnemployment : FALLBACK_DATA.unemployment;

  const employmentLive = Boolean(eurostatEmployment && Object.keys(eurostatEmployment).length > 0);
  const employment = employmentLive ? eurostatEmployment : FALLBACK_DATA.employment;
    
  const oecdLive = Boolean(oecdWages && Object.keys(oecdWages).length > 0);

  const eurostatSalaryLive = Boolean(eurostatSalaries && Object.keys(eurostatSalaries).length > 0);

  // Per country: OECD where it publishes EUR figures, otherwise Eurostat,
  // otherwise the hardcoded fallback. Copies keep shared objects unmodified.
  const avgSalary = {};
  const salarySource = {};
  Object.values(EU_COUNTRY_MAPPING).forEach(code => {
    const hasValues = years => years && Object.keys(years).length > 0;
    if (oecdLive && hasValues(oecdWages[code])) {
      avgSalary[code] = { ...oecdWages[code] };
      salarySource[code] = 'OECD';
    } else if (eurostatSalaryLive && hasValues(eurostatSalaries[code])) {
      avgSalary[code] = { ...eurostatSalaries[code] };
      salarySource[code] = 'Eurostat';
    } else {
      avgSalary[code] = { ...FALLBACK_DATA.avgSalary[code] };
      salarySource[code] = `${FALLBACK_DATA.avgSalarySource[code] || 'OECD'} (fallback)`;
    }
  });

  // Apply Baltic overrides
  Object.entries(BALTIC_OVERRIDES).forEach(([code, data]) => {
    avgSalary[code] = { 
      ...avgSalary[code],
      [data.period]: data.avgSalary 
    };
    salarySource[code] = data.source;
  });
  
  // Median salary: published national figure for the Baltics (override period
  // only), otherwise an estimate from the country's median-to-mean ratio
  const medSalary = {};
  const medSalaryEstimated = {};
  Object.entries(avgSalary).forEach(([code, years]) => {
    const override = BALTIC_OVERRIDES[code];
    if (override) {
      medSalary[code] = { [override.period]: override.medSalary };
      medSalaryEstimated[code] = false;
    } else {
      medSalary[code] = {};
      const ratio = MEDIAN_TO_MEAN_RATIO[code] ?? DEFAULT_MEDIAN_TO_MEAN_RATIO;
      Object.entries(years).forEach(([year, value]) => {
        medSalary[code][year] = Math.round(value * ratio);
      });
      medSalaryEstimated[code] = true;
    }
  });
  
  // Minimum wage: latest Eurostat figure per country, with the manual notes;
  // countries without a statutory minimum keep their manual entry
  const minimumWageLive = Boolean(eurostatMinimumWages && Object.keys(eurostatMinimumWages).length > 0);
  const minimumWage = {};
  const minimumWageHistory = {};
  Object.entries(MINIMUM_WAGES).forEach(([code, manual]) => {
    const series = minimumWageLive ? eurostatMinimumWages[code] : null;
    const periods = series ? Object.keys(series).sort() : [];
    if (manual.monthly !== null && periods.length > 0) {
      const period = periods[periods.length - 1];
      const monthly = Math.round(series[period]);
      minimumWage[code] = { ...manual, monthly, annual: monthly * 12, period };
      minimumWageHistory[code] = Object.fromEntries(
        periods.map(p => [p, Math.round(series[p]) * 12])
      );
    } else {
      minimumWage[code] = { ...manual };
    }
  });

  // Build response
  const response = {
    unemployment,
    employment,
    avgSalary,
    medSalary,
    medSalaryEstimated,
    minimumWage,
    minimumWageHistory,
    salarySource,
    metadata: {
      fetchedAt: new Date().toISOString(),
      sources: {
        salary: 'OECD Average Annual Wages for euro-area OECD members; Eurostat (nama_10_fte) for BG, HR, CY, CZ, DK, HU, MT, PL, RO, SE; national statistics for EE, LV, LT',
        medianSalary: 'National statistics for EE, LV, LT; elsewhere estimated from the average using each country\'s median-to-mean earnings ratio (Eurostat Structure of Earnings Survey 2022)',
        unemployment: 'Eurostat (une_rt_m)',
        employment: 'Eurostat (lfsi_emp_q, age 15-74, seasonally adjusted)',
        minimumWage: 'Eurostat (earn_mw_cur)',
        incomeTax: 'Statutory national rates for 2026'
      },
      balticOverrides: Object.fromEntries(
        Object.entries(BALTIC_OVERRIDES).map(([code, data]) => [
          code, 
          { source: data.source, period: data.period, lastUpdated: data.lastUpdated }
        ])
      ),
      dataQuality: {
        oecdData: oecdLive ? 'live' : 'fallback',
        eurostatSalaryData: eurostatSalaryLive ? 'live' : 'fallback',
        unemploymentData: unemploymentLive ? 'live' : 'fallback',
        employmentData: employmentLive ? 'live' : 'fallback',
        minimumWageData: minimumWageLive ? 'live' : 'fallback'
      }
    }
  };
  
  console.log('Data quality:', response.metadata.dataQuality);
  
  return NextResponse.json(response);
}
