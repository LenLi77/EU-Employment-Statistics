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
// MINIMUM WAGES (July 2026) - Monthly gross in EUR
// Source: Eurostat earn_mw_cur (1 July 2026); RO national rate from 1 July 2026
// Updated: December 2026 - Eurostat publishes new rates each January and July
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
  RO: { monthly: 850, annual: 10200 },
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

// Non-OECD EU members need fallback data
// Source: Eurostat average full-time adjusted salary per employee (nama_10_fte)
// BG, CY, RO: 2025 (published Nov 2026); HR, MT: 2024
// Median is not stored here - it is estimated from the average in the handler
const NON_OECD_EU = {
  BG: { avgSalary: 16201, year: '2025' },   // Bulgaria
  HR: { avgSalary: 23446, year: '2024' },   // Croatia
  CY: { avgSalary: 29547, year: '2025' },   // Cyprus
  MT: { avgSalary: 33499, year: '2024' },   // Malta
  RO: { avgSalary: 20818, year: '2025' }    // Romania
};

// =====================================================
// OECD API FUNCTIONS
// =====================================================

async function fetchOECDWages() {
  // OECD Average Annual Wages dataset
  // Documentation: https://data-explorer.oecd.org/
  const oecdCountries = OECD_EU_MEMBERS.join('+');
  
  // Fetch in EUR, current prices
  const url = `https://sdmx.oecd.org/public/rest/data/OECD.ELS.SAE,DSD_EARNINGS@AV_AN_WAGE,1.0/${oecdCountries}..EUR..?format=jsondata&startPeriod=2020&dimensionAtObservation=AllDimensions`;
  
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
    
    const structure = data.data.structure;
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

async function fetchEurostatEmployment() {
  const countries = Object.values(EU_COUNTRY_MAPPING).map(c => `geo=${c}`).join('&');
  const url = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/lfsi_emp_a?format=JSON&${countries}&indic_em=EMP_LFS&sex=T&age=Y15-64&unit=THS_PER&sinceTimePeriod=2020`;
  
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
    const geoKeys = Object.keys(geoIndex);
    const timeKeys = Object.keys(timeIndex);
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
    AT: { '2024': 4480 }, BE: { '2024': 5020 }, BG: { '2024': 3150 },
    HR: { '2024': 1720 }, CY: { '2024': 465 }, CZ: { '2024': 5320 },
    DK: { '2024': 3020 }, EE: { '2024': 705 }, FI: { '2024': 2680 },
    FR: { '2024': 28600 }, DE: { '2024': 45200 }, EL: { '2024': 4280 },
    HU: { '2024': 4720 }, IE: { '2024': 2650 }, IT: { '2024': 23800 },
    LV: { '2024': 920 }, LT: { '2024': 1450 }, LU: { '2024': 328 },
    MT: { '2024': 295 }, NL: { '2024': 9450 }, PL: { '2024': 17200 },
    PT: { '2024': 5080 }, RO: { '2024': 8350 }, SK: { '2024': 2620 },
    SI: { '2024': 1020 }, ES: { '2024': 21400 }, SE: { '2024': 5280 }
  },
  avgSalary: {
    AT: { '2023': 53520 }, BE: { '2023': 54150 }, BG: { '2023': 14400 },
    HR: { '2023': 19200 }, CY: { '2023': 28800 }, CZ: { '2023': 21600 },
    DK: { '2023': 62640 }, EE: { '2023': 23280 }, FI: { '2023': 48960 },
    FR: { '2023': 45120 }, DE: { '2023': 53760 }, EL: { '2023': 20640 },
    HU: { '2023': 18000 }, IE: { '2023': 55200 }, IT: { '2023': 37440 },
    LV: { '2023': 19560 }, LT: { '2023': 24000 }, LU: { '2023': 72480 },
    MT: { '2023': 27600 }, NL: { '2023': 58080 }, PL: { '2023': 18720 },
    PT: { '2023': 23520 }, RO: { '2023': 17400 }, SK: { '2023': 18480 },
    SI: { '2023': 28080 }, ES: { '2023': 31200 }, SE: { '2023': 51600 }
  }
};

// =====================================================
// MAIN API HANDLER
// =====================================================

export async function GET() {
  console.log('=== EU Employment Stats API ===');
  
  // Fetch data from multiple sources in parallel
  const [oecdWages, eurostatUnemployment, eurostatEmployment] = await Promise.all([
    fetchOECDWages(),
    fetchEurostatUnemployment(),
    fetchEurostatEmployment()
  ]);
  
  // Use fetched data or fallback
  const unemploymentLive = Boolean(eurostatUnemployment && Object.keys(eurostatUnemployment).length > 0);
  const unemployment = unemploymentLive ? eurostatUnemployment : FALLBACK_DATA.unemployment;

  const employmentLive = Boolean(eurostatEmployment && Object.keys(eurostatEmployment).length > 0);
  const employment = employmentLive ? eurostatEmployment : FALLBACK_DATA.employment;
    
  const oecdLive = Boolean(oecdWages && Object.keys(oecdWages).length > 0);

  // Copy so the shared fallback object is never modified between requests
  const avgSalary = {};
  Object.entries(oecdLive ? oecdWages : FALLBACK_DATA.avgSalary).forEach(([code, years]) => {
    avgSalary[code] = { ...years };
  });

  const salarySource = {};
  Object.keys(avgSalary).forEach(code => {
    salarySource[code] = oecdLive ? 'OECD' : 'OECD (fallback)';
  });

  // Add non-OECD EU countries (Eurostat figures, entered manually)
  Object.entries(NON_OECD_EU).forEach(([code, data]) => {
    avgSalary[code] = { ...avgSalary[code], [data.year]: data.avgSalary };
    salarySource[code] = 'Eurostat';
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
  // only), otherwise an estimate at 82% of the average
  const medSalary = {};
  const medSalaryEstimated = {};
  Object.entries(avgSalary).forEach(([code, years]) => {
    const override = BALTIC_OVERRIDES[code];
    if (override) {
      medSalary[code] = { [override.period]: override.medSalary };
      medSalaryEstimated[code] = false;
    } else {
      medSalary[code] = {};
      Object.entries(years).forEach(([year, value]) => {
        medSalary[code][year] = Math.round(value * 0.82);
      });
      medSalaryEstimated[code] = true;
    }
  });
  
  // Build response
  const response = {
    unemployment,
    employment,
    avgSalary,
    medSalary,
    medSalaryEstimated,
    minimumWage: MINIMUM_WAGES,
    salarySource,
    metadata: {
      fetchedAt: new Date().toISOString(),
      sources: {
        salary: 'OECD Average Annual Wages; Eurostat for BG, HR, CY, MT, RO; national statistics for EE, LV, LT',
        medianSalary: 'National statistics for EE, LV, LT; elsewhere estimated as 82% of the average',
        unemployment: 'Eurostat (une_rt_m)',
        employment: 'Eurostat (lfsi_emp_a)',
        minimumWage: 'Eurostat (July 2026)'
      },
      balticOverrides: Object.fromEntries(
        Object.entries(BALTIC_OVERRIDES).map(([code, data]) => [
          code, 
          { source: data.source, period: data.period, lastUpdated: data.lastUpdated }
        ])
      ),
      dataQuality: {
        oecdData: oecdLive ? 'live' : 'fallback',
        unemploymentData: unemploymentLive ? 'live' : 'fallback',
        employmentData: employmentLive ? 'live' : 'fallback'
      }
    }
  };
  
  console.log('Data quality:', response.metadata.dataQuality);
  
  return NextResponse.json(response);
}
