'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid
} from 'recharts';
import { 
  EU_COUNTRIES, 
  TAX_DATA, 
  BALTIC_COUNTRIES,
  fetchAllEUStats, 
  getLatestValue 
} from '@/lib/eurostat';

// =====================================================
// CONSTANTS
// =====================================================
const CACHE_KEY = 'eu_employment_stats_v8';
const CACHE_DURATION = 24 * 60 * 60 * 1000;
const CHART_METRIC_LABELS = {
  unemploymentRate: 'Unemployment Rate',
  employmentCount: 'Employment Count',
  averageSalary: 'Average Salary',
  minimumWage: 'Minimum Wage'
};

// =====================================================
// HELPERS
// =====================================================
function formatNumber(num) {
  if (num === null || num === undefined) return 'N/A';
  return num.toLocaleString('en-EU');
}

function formatCurrency(num) {
  if (num === null || num === undefined) return 'N/A';
  return `€${Math.round(num).toLocaleString('en-EU')}`;
}

function formatPercent(num) {
  if (num === null || num === undefined) return 'N/A';
  return `${num.toFixed(1)}%`;
}

// Eurostat uses EL for Greece; show the familiar ISO code GR instead
function getDisplayCode(countryCode) {
  return countryCode === 'EL' ? 'GR' : countryCode;
}

function getFlagEmoji(countryCode) {
  const code = getDisplayCode(countryCode);
  const codePoints = code.toUpperCase().split('').map(char => 127397 + char.charCodeAt());
  return String.fromCodePoint(...codePoints);
}

// =====================================================
// CUSTOM HOOK FOR CACHED DATA
// =====================================================
function useCachedEUStats() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadData = async (forceRefresh = false) => {
    setLoading(true);
    setError(null);

    if (!forceRefresh) {
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
          const { data: cachedData, timestamp } = JSON.parse(cached);
          if (Date.now() - timestamp < CACHE_DURATION) {
            setData(cachedData);
            setLastUpdated(new Date(timestamp));
            setLoading(false);
            return;
          }
        }
      } catch (e) {
        console.warn('Cache read failed:', e);
      }
    }

    try {
      const freshData = await fetchAllEUStats();
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          data: freshData,
          timestamp: Date.now()
        }));
      } catch (e) {
        console.warn('Cache write failed:', e);
      }
      setData(freshData);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message);
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
          const { data: cachedData, timestamp } = JSON.parse(cached);
          setData(cachedData);
          setLastUpdated(new Date(timestamp));
        }
      } catch (e) {}
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const refresh = () => loadData(true);

  return { data, loading, error, lastUpdated, refresh };
}

// =====================================================
// SOURCE BADGE COMPONENT
// =====================================================
function SourceBadge({ source, isBaltic }) {
  if (isBaltic) {
    return (
      <span style={{
        display: 'inline-block',
        padding: '2px 6px',
        fontSize: '9px',
        fontWeight: 600,
        background: '#dbeafe',
        color: '#1e40af',
        borderRadius: '4px',
        marginLeft: '4px'
      }}>
        {source?.split(' ')[1] || 'National'}
      </span>
    );
  }
  return null;
}

// =====================================================
// MAIN COMPONENT
// =====================================================
export default function EUEmploymentStats() {
  const { data, loading, error, lastUpdated, refresh } = useCachedEUStats();
  const [sortField, setSortField] = useState('averageSalary');
  const [sortDir, setSortDir] = useState('desc');
  const [selectedCountry, setSelectedCountry] = useState(null);
  // Chart starts collapsed so the table is visible straight away on small screens
  const [chartOpen, setChartOpen] = useState(false);
  const chartRef = useRef(null);

  const showCountryChart = (code) => {
    setSelectedCountry(code);
    setChartOpen(true);
    // Wait for the chart to render before scrolling to it
    setTimeout(() => chartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };
  const [chartMetric, setChartMetric] = useState('unemploymentRate');

  // Process API data into table format
  const tableData = useMemo(() => {
    if (!data) return [];

    return Object.entries(EU_COUNTRIES).map(([code, name]) => {
      const unemp = getLatestValue(data.unemployment?.[code]);
      const emp = getLatestValue(data.employment?.[code]);
      const avg = getLatestValue(data.avgSalary?.[code]);
      const med = getLatestValue(data.medSalary?.[code]);
      const tax = TAX_DATA[code];
      const minWage = data.minimumWage?.[code];
      const salarySource = data.salarySource?.[code] || 'OECD';
      const isBaltic = BALTIC_COUNTRIES.includes(code);

      return {
        code,
        name,
        isBaltic,
        salarySource,
        averageSalary: avg?.value ? Math.round(avg.value) : null,
        averageSalaryYear: avg?.period,
        medianSalary: med?.value ? Math.round(med.value) : null,
        medianSalaryYear: med?.period,
        medianSalaryEstimated: data.medSalaryEstimated?.[code] ?? !isBaltic,
        minimumWage: minWage?.annual,
        minimumWageMonthly: minWage?.monthly,
        minimumWageNote: minWage?.note,
        minimumWageEffective: minWage?.effective,
        unemploymentRate: unemp?.value,
        unemploymentPeriod: unemp?.period,
        employmentCount: emp?.value ? Math.round(emp.value * 1000) : null,
        employmentYear: emp?.period,
        taxMin: tax?.min,
        taxMax: tax?.max,
        taxType: tax?.type,
        taxBrackets: tax?.brackets,
        taxNote: tax?.note,
        history: {
          unemploymentRate: data.unemployment?.[code] || {},
          // Eurostat reports thousands of persons; the table shows persons
          employmentCount: Object.fromEntries(
            Object.entries(data.employment?.[code] || {}).map(([period, value]) => [period, Math.round(value * 1000)])
          ),
          // Annual series only: quarterly national figures are a different measure
          averageSalary: Object.fromEntries(
            Object.entries(data.avgSalary?.[code] || {}).filter(([period]) => /^\d{4}$/.test(period))
          ),
          minimumWage: data.minimumWageHistory?.[code] || {}
        }
      };
    });
  }, [data]);

  // Sort data
  const sortedData = useMemo(() => {
    return [...tableData].sort((a, b) => {
      let aVal = a[sortField];
      let bVal = b[sortField];

      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;

      if (typeof aVal === 'string') {
        return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortDir === 'asc' ? aVal - bVal : bVal - aVal;
    });
  }, [tableData, sortField, sortDir]);

  // Chart data
  const chartData = useMemo(() => {
    if (selectedCountry) {
      const country = tableData.find(c => c.code === selectedCountry);
      if (!country) return [];

      // Metrics without a time series for this country have no history
      const historyData = country.history[chartMetric] || {};

      return Object.entries(historyData)
        .map(([period, value]) => ({ period, value }))
        .sort((a, b) => a.period.localeCompare(b.period))
        .slice(-24);
    }

    return sortedData
      .filter(c => c[chartMetric] !== null && c[chartMetric] !== undefined)
      .map(c => ({
        // Full names on the axis: two-letter codes such as EL or SI are easy to misread
        name: c.name,
        fullName: c.name,
        value: c[chartMetric],
        isBaltic: c.isBaltic
      }));
  }, [selectedCountry, chartMetric, tableData, sortedData]);

  // Sort handler
  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  // Sortable header component
  const SortHeader = ({ field, children, width }) => (
    <th
      onClick={() => handleSort(field)}
      style={{
        padding: '12px 12px',
        textAlign: 'left',
        fontSize: '11px',
        fontWeight: 600,
        color: '#6b7280',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        cursor: 'pointer',
        userSelect: 'none',
        whiteSpace: 'nowrap',
        background: sortField === field ? '#f3f4f6' : 'transparent',
        width: width || 'auto'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        {children}
        {sortField === field && (
          <span style={{ color: '#6366f1' }}>{sortDir === 'asc' ? '↑' : '↓'}</span>
        )}
      </div>
    </th>
  );

  // Loading state
  if (loading && !data) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f8fafc'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: '48px',
            height: '48px',
            border: '4px solid #e5e7eb',
            borderTopColor: '#6366f1',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            margin: '0 auto 16px'
          }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ color: '#6b7280' }}>Loading EU employment statistics...</p>
          <p style={{ color: '#9ca3af', fontSize: '14px', marginTop: '8px' }}>Fetching from OECD & Eurostat</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc' }}>
      {/* Header */}
      <header style={{
        background: 'white',
        borderBottom: '1px solid #e5e7eb',
        position: 'sticky',
        top: 0,
        zIndex: 10
      }}>
        <div style={{
          maxWidth: '1400px',
          margin: '0 auto',
          padding: '16px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          // Let the badges and Refresh button drop below the title on narrow screens
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: '#111827', margin: 0 }}>
              EU Employment Statistics
            </h1>
            <p style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>
              Salary: OECD, Eurostat + Baltic national statistics • Unemployment: Eurostat • 
              {lastUpdated ? ` Updated ${lastUpdated.toLocaleDateString()}` : ''}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {data?.metadata?.dataQuality && (
              <div style={{ display: 'flex', gap: '8px', fontSize: '11px', whiteSpace: 'nowrap' }}>
                <span style={{
                  padding: '4px 8px',
                  borderRadius: '4px',
                  background: data.metadata.dataQuality.oecdData === 'live' ? '#dcfce7' : '#fef3c7',
                  color: data.metadata.dataQuality.oecdData === 'live' ? '#166534' : '#92400e'
                }}>
                  OECD: {data.metadata.dataQuality.oecdData}
                </span>
                <span style={{
                  padding: '4px 8px',
                  borderRadius: '4px',
                  background: data.metadata.dataQuality.unemploymentData === 'live' ? '#dcfce7' : '#fef3c7',
                  color: data.metadata.dataQuality.unemploymentData === 'live' ? '#166534' : '#92400e'
                }}>
                  Eurostat: {data.metadata.dataQuality.unemploymentData}
                </span>
              </div>
            )}
            <button
              onClick={refresh}
              disabled={loading}
              style={{
                padding: '10px 20px',
                background: loading ? '#9ca3af' : '#6366f1',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                fontSize: '14px',
                fontWeight: 500,
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                whiteSpace: 'nowrap'
              }}
            >
              <span style={{ 
                display: 'inline-block',
                animation: loading ? 'spin 1s linear infinite' : 'none'
              }}>↻</span>
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: '1400px', margin: '0 auto', padding: '32px 24px' }}>
        {/* Error Banner */}
        {error && (
          <div style={{
            marginBottom: '24px',
            padding: '16px',
            background: '#fef3c7',
            border: '1px solid #fcd34d',
            borderRadius: '8px',
            color: '#92400e'
          }}>
            ⚠️ {error} — Showing cached data
          </div>
        )}

        {/* Chart Section */}
        <div ref={chartRef} style={{
          background: 'white',
          borderRadius: '12px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
          border: '1px solid #e5e7eb',
          padding: '24px',
          marginBottom: '32px'
        }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: chartOpen ? '24px' : 0
          }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, color: '#111827', margin: 0 }}>
                {selectedCountry
                  ? `${EU_COUNTRIES[selectedCountry]} - ${CHART_METRIC_LABELS[chartMetric]} - Historical Trend`
                  : 'EU Countries Comparison'
                }
              </h2>
              {selectedCountry && (
                <button
                  onClick={() => setSelectedCountry(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#6366f1',
                    fontSize: '14px',
                    cursor: 'pointer',
                    marginTop: '4px',
                    padding: 0
                  }}
                >
                  ← Back to all countries
                </button>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              {chartOpen && (
            <select
              value={chartMetric}
              onChange={(e) => setChartMetric(e.target.value)}
              style={{
                padding: '8px 12px',
                border: '1px solid #e5e7eb',
                borderRadius: '8px',
                fontSize: '14px',
                background: 'white'
              }}
            >
              <option value="unemploymentRate">Unemployment Rate</option>
              <option value="employmentCount">Employment Count</option>
              <option value="averageSalary">Average Salary</option>
              <option value="minimumWage">Minimum Wage (Annual)</option>
            </select>
              )}
              <button
                onClick={() => setChartOpen(open => !open)}
                aria-expanded={chartOpen}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #e5e7eb',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: chartOpen ? 'white' : '#6366f1',
                  color: chartOpen ? '#374151' : 'white',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                {chartOpen ? 'Hide chart ▲' : 'Show chart ▼'}
              </button>
            </div>
          </div>

          {chartOpen && (selectedCountry && chartData.length === 0 ? (
            <div style={{
              height: 350,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#6b7280',
              fontSize: '14px'
            }}>
              No historical data available for {CHART_METRIC_LABELS[chartMetric]}.
            </div>
          ) : (
          <ResponsiveContainer width="100%" height={selectedCountry ? 350 : Math.max(350, chartData.length * 24 + 40)}>
            {selectedCountry ? (
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value) =>
                    chartMetric.includes('Salary') || chartMetric === 'minimumWage' ? formatCurrency(value) :
                    chartMetric === 'unemploymentRate' ? formatPercent(value) :
                    formatNumber(value)
                  }
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              </LineChart>
            ) : (
              <BarChart data={chartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} interval={0} />
                <Tooltip
                  formatter={(value, name, props) => [
                    chartMetric.includes('Salary') || chartMetric === 'minimumWage' ? formatCurrency(value) :
                    chartMetric === 'unemploymentRate' ? formatPercent(value) :
                    formatNumber(value),
                    props.payload.fullName
                  ]}
                />
                <Bar 
                  dataKey="value" 
                  fill="#6366f1" 
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
          ))}
        </div>

        {/* Data Table */}
        <div style={{
          background: 'white',
          borderRadius: '12px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
          border: '1px solid #e5e7eb',
          overflow: 'hidden'
        }}>
          <div style={{
            padding: '20px 24px',
            borderBottom: '1px solid #e5e7eb',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, color: '#111827', margin: 0 }}>
                All EU Countries
              </h2>
              <p style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>
                Click on a country to see historical trends
              </p>
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', fontSize: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ 
                  display: 'inline-block', 
                  width: '8px', 
                  height: '8px', 
                  background: '#dbeafe', 
                  borderRadius: '2px' 
                }}></span>
                Baltic (National Stats)
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ 
                  display: 'inline-block', 
                  width: '8px', 
                  height: '8px', 
                  background: '#f3f4f6', 
                  borderRadius: '2px' 
                }}></span>
                Other (OECD / Eurostat)
              </span>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1100px' }}>
              <thead style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                <tr>
                  <SortHeader field="name" width="180px">Country</SortHeader>
                  <SortHeader field="averageSalary">Avg Salary</SortHeader>
                  <SortHeader field="medianSalary">Median</SortHeader>
                  <SortHeader field="minimumWage">Min Wage</SortHeader>
                  <SortHeader field="taxMax">Income Tax</SortHeader>
                  <SortHeader field="employmentCount">Employed</SortHeader>
                  <SortHeader field="unemploymentRate">Unemployment</SortHeader>
                </tr>
              </thead>
              <tbody>
                {sortedData.map((country, index) => (
                  <tr
                    key={country.code}
                    onClick={() => showCountryChart(country.code)}
                    style={{
                      borderBottom: '1px solid #f3f4f6',
                      cursor: 'pointer',
                      background: country.isBaltic 
                        ? '#f0f9ff' 
                        : index % 2 === 0 ? 'white' : '#f9fafb'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = '#eef2ff'}
                    onMouseLeave={(e) => e.currentTarget.style.background = country.isBaltic 
                      ? '#f0f9ff' 
                      : index % 2 === 0 ? 'white' : '#f9fafb'}
                  >
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span style={{ fontSize: '24px' }}>{getFlagEmoji(country.code)}</span>
                        <div>
                          <div style={{ fontWeight: 500, color: '#111827', display: 'flex', alignItems: 'center' }}>
                            {country.name}
                            {country.isBaltic && (
                              <span style={{
                                marginLeft: '6px',
                                padding: '2px 6px',
                                fontSize: '9px',
                                fontWeight: 600,
                                background: '#dbeafe',
                                color: '#1e40af',
                                borderRadius: '4px'
                              }}>
                                BALTIC
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '11px', color: '#9ca3af' }}>{getDisplayCode(country.code)}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ fontWeight: 500 }}>{formatCurrency(country.averageSalary)}</div>
                      {country.averageSalary != null && (
                        <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                          €{Math.round(country.averageSalary / 12).toLocaleString()}/mo
                        </div>
                      )}
                      <div style={{ fontSize: '11px', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {country.averageSalaryYear}
                        {country.isBaltic && (
                          <span style={{ color: '#2563eb', fontWeight: 500 }}>• National</span>
                        )}
                        {!country.isBaltic && country.salarySource === 'Eurostat' && (
                          <span>• Eurostat</span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ fontWeight: 500 }}>{formatCurrency(country.medianSalary)}</div>
                      {country.medianSalaryYear && (
                        <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                          {country.medianSalaryYear}
                          {country.medianSalary !== null && country.medianSalaryEstimated && ' • est.'}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px 12px' }}>
                      {country.minimumWage ? (
                        <>
                          <div style={{ fontWeight: 500 }}>{formatCurrency(country.minimumWage)}</div>
                          <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                            €{country.minimumWageMonthly?.toLocaleString()}/mo
                            {country.minimumWageNote && (
                              <span style={{ marginLeft: '4px', color: '#6366f1' }}>
                                • {country.minimumWageNote}
                              </span>
                            )}
                          </div>
                        </>
                      ) : country.minimumWageEffective ? (
                        <>
                          <div style={{ fontWeight: 500, color: '#6b7280', fontStyle: 'italic' }}>
                            ~€{(country.minimumWageEffective * 12).toLocaleString()}
                          </div>
                          <div style={{ fontSize: '11px', color: '#6366f1' }}>
                            {country.minimumWageNote}
                          </div>
                        </>
                      ) : (
                        <>
                          <div style={{ fontWeight: 500, color: '#9ca3af' }}>—</div>
                          <div style={{ fontSize: '11px', color: '#6366f1' }}>
                            {country.minimumWageNote || 'No statutory min'}
                          </div>
                        </>
                      )}
                    </td>
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ fontWeight: 500 }}>
                        {country.taxType === 'Flat'
                          ? `${country.taxMin}%`
                          : `${country.taxMin}% - ${country.taxMax}%`
                        }
                      </div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                        {country.taxType} ({country.taxBrackets} {country.taxBrackets === 1 ? 'rate' : 'brackets'})
                      </div>
                      {country.taxNote && (
                        <div style={{ fontSize: '11px', color: '#6366f1' }}>{country.taxNote}</div>
                      )}
                    </td>
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ fontWeight: 500 }}>{formatNumber(country.employmentCount)}</div>
                      {country.employmentYear && (
                        <div style={{ fontSize: '11px', color: '#9ca3af' }}>{country.employmentYear}</div>
                      )}
                    </td>
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{
                          fontWeight: 500,
                          color: country.unemploymentRate < 5 ? '#16a34a' :
                                 country.unemploymentRate < 10 ? '#ca8a04' : '#dc2626'
                        }}>
                          {formatPercent(country.unemploymentRate)}
                        </span>
                        <div style={{
                          width: '60px',
                          height: '8px',
                          background: '#e5e7eb',
                          borderRadius: '4px',
                          overflow: 'hidden'
                        }}>
                          <div style={{
                            height: '100%',
                            borderRadius: '4px',
                            width: `${Math.min((country.unemploymentRate || 0) * 5, 100)}%`,
                            background: country.unemploymentRate < 5 ? '#22c55e' :
                                        country.unemploymentRate < 10 ? '#eab308' : '#ef4444'
                          }} />
                        </div>
                      </div>
                      {country.unemploymentPeriod && (
                        <div style={{ fontSize: '11px', color: '#9ca3af' }}>{country.unemploymentPeriod}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

       {/* Footer */}
<div style={{
  marginTop: '32px',
  padding: '20px',
  background: 'white',
  borderRadius: '12px',
  border: '1px solid #e5e7eb'
}}>
  <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#111827', marginBottom: '12px' }}>
    Data Sources
  </h3>
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', fontSize: '13px', color: '#6b7280' }}>
    <div>
      <strong>Average Salary:</strong>{' '}
      <a href="https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=DSD_EARNINGS%40AV_AN_WAGE&df[ag]=OECD.ELS.SAE" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>
        OECD Average Annual Wages
      </a>
      ; Eurostat for Bulgaria, Croatia, Cyprus, Czechia, Denmark, Hungary, Malta, Poland, Romania and Sweden
    </div>
    <div>
      <strong>Median Salary:</strong>{' '}
      national statistics for the Baltic countries; elsewhere an estimate from the average using each country's median-to-mean earnings ratio (Eurostat Structure of Earnings Survey 2022), marked "est."
    </div>
    <div>
      <strong>Unemployment:</strong>{' '}
      <a href="https://ec.europa.eu/eurostat/databrowser/view/une_rt_m/default/table" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>
        Eurostat (une_rt_m)
      </a>
    </div>
    <div>
      <strong>Employment:</strong>{' '}
      <a href="https://ec.europa.eu/eurostat/databrowser/view/lfsi_emp_q/default/table" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>
        Eurostat (lfsi_emp_q)
      </a>
      , employed persons aged 15-74, seasonally adjusted
    </div>
    <div>
      <strong>Minimum Wage:</strong>{' '}
      <a href="https://ec.europa.eu/eurostat/databrowser/view/earn_mw_cur/default/table" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>
        Eurostat (earn_mw_cur)
      </a>
      ; "Collective ~" figures for countries without a statutory minimum are rough estimates
    </div>
    <div>
      <strong>Income Tax:</strong>{' '}
      statutory national rates for 2026, see{' '}
      <a href="https://taxsummaries.pwc.com/" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>
        PwC Worldwide Tax Summaries
      </a>
    </div>
  </div>
  
  <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #e5e7eb' }}>
    <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#111827', marginBottom: '8px' }}>
      Baltic Countries (National Statistics)
    </h4>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', fontSize: '12px', color: '#6b7280' }}>
      <div>
        🇪🇪 <a href="https://stat.ee/en/find-statistics/statistics-theme/work-life/wages-and-labour-costs" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>Statistics Estonia</a>
      </div>
      <div>
        🇱🇻 <a href="https://stat.gov.lv/en/statistics-themes/labour-market/wages" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>Statistics Latvia</a>
      </div>
      <div>
        🇱🇹 <a href="https://osp.stat.gov.lt/en/statistical-data-on-wages" target="_blank" rel="noopener noreferrer" style={{ color: '#6366f1', textDecoration: 'none' }}>Statistics Lithuania</a>
      </div>
    </div>
  </div>

  {data?.metadata?.balticOverrides && (
    <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #e5e7eb' }}>
      <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#111827', marginBottom: '8px' }}>
        Last Updated
      </h4>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', fontSize: '12px', color: '#6b7280' }}>
        {Object.entries(data.metadata.balticOverrides).map(([code, info]) => (
          <div key={code}>
            <strong>{EU_COUNTRIES[code]}:</strong> {info.period} (updated {info.lastUpdated})
          </div>
        ))}
      </div>
    </div>
  )}
          
  <p style={{ marginTop: '16px', fontSize: '11px', color: '#9ca3af' }}>
    Data is fetched live from official APIs and cached for 24 hours. Income tax rates are entered manually and reflect 2026 rules.
  </p>
</div>

      </main>
    </div>
  );
}
