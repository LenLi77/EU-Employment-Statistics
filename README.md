# EU Employment Statistics

A real-time dashboard displaying employment statistics for all 27 EU countries, powered by Eurostat API.

![Dashboard Preview](preview.png)

## Features

- 📊 **Live Data** - Fetches directly from Eurostat API
- 🔄 **24-Hour Cache** - Fast loading with automatic daily refresh
- 🇪🇺 **All EU 27** - Complete coverage of EU member states
- 📈 **Interactive Charts** - Compare countries or view historical trends
- 💰 **Income Tax Info** - 2024 tax brackets for each country
- 📱 **Responsive** - Works on desktop and mobile

## Data Sources

| Metric | Source | Update Frequency |
|--------|------------------|------------------|
| Unemployment Rate | une_rt_m | Monthly |
| Employment Count | lfsi_emp_q (age 15-74, seasonally adjusted) | Quarterly |
| Average Salary | OECD Average Annual Wages for euro-area OECD members (live); Eurostat nama_10_fte for BG, HR, CY, CZ, DK, HU, MT, PL, RO, SE (live); national statistics for EE, LV, LT (manual) | Annual; Baltics quarterly |
| Median Salary | National statistics for EE, LV, LT (manual); elsewhere estimated from the average using each country's median-to-mean earnings ratio (Eurostat Structure of Earnings Survey 2022) | Baltics quarterly |
| Minimum Wage | Eurostat earn_mw_cur (live); notes and collective-agreement estimates manual | January and July |
| Income Tax | Manual | Annual |

## Tech Stack

- **Framework**: Next.js 14
- **Charts**: Recharts
- **Styling**: Inline CSS (no dependencies)
- **Deployment**: Vercel

## Local Development
```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Deployment

Push to GitHub and import to Vercel - auto-deploys on every commit.

## Embed on Your Website
```html
<iframe 
  src="https://your-app.vercel.app" 
  width="100%" 
  height="800" 
  frameborder="0">
</iframe>
```

## License

MIT
