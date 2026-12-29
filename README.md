# AeroShield — Hyper-Local Air Quality & Health Action Planner

![AeroShield Live Dashboard](demo.png)

> **HackTheCure 2026 · Track 6: Environmental Development**

AeroShield translates live, complex air-pollutant data into a personalized, **WHO 2021-grounded daily action plan**—plus a deterministic **Best Outdoor Window**—so vulnerable groups know *when* and *how* to safely step outside.

## Why This Matters (Health Impact)
Raw AQI numbers don't tell an outdoor delivery rider, a child with asthma, or an elderly resident what to actually *do*. AeroShield turns real-time pollutant forecasts into clear, persona-specific guidance:
- **Outdoor Delivery Workers & Commuters:** Shift planning, N95/FFP2 reminders, and rest-break timing.
- **Children & Adults with Asthma:** Low-exposure windows and trigger-avoidance steps.
- **Elderly Residents (65+) & Athletes:** Safe exertion windows and indoor ventilation advice.

## Key Features
- **Live City Search & Geocoding:** Powered by the Open-Meteo Geocoding API (no key required).
- **WHO 2021 Threshold Multipliers:** Compares live PM₂.₅, PM₁₀, NO₂, and O₃ against official WHO 2021 Global Air Quality Guidelines.
- **Deterministic "Best Outdoor Window":** Scans the next 24 hours of Open-Meteo hourly forecasts to identify the lowest-exposure hour.
- **Resilient AI Action Plan:** Generates structured, persona-tailored guidance using the Gemini API (`@google/genai`), with automatic multi-model fallback and a deterministic WHO-based fallback so the app never fails during high API demand.
- **Interactive 24-Hour Chart:** Visualizes hourly PM₂.₅ trends against the WHO 24-hour guideline (15 µg/m³).

## Tech Stack
- **Backend:** Node.js, Express 5, `@google/genai` (Gemini API), `dotenv`
- **Frontend:** HTML5, Tailwind CSS (CDN), Chart.js
- **Data Sources:** [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api)

## Evidence & Standards Cited
Thresholds are hardcoded from the **World Health Organization (WHO) Global Air Quality Guidelines (2021)**:
| Pollutant | WHO 2021 Guideline | Averaging Period |
| :--- | :--- | :--- |
| **PM₂.₅** | 15 µg/m³ | 24-hour mean |
| **PM₁₀** | 45 µg/m³ | 24-hour mean |
| **NO₂** | 25 µg/m³ | 24-hour mean |
| **Ozone (O₃)** | 100 µg/m³ | 8-hour peak mean |

## Known Limitations & Feasibility
- Modelled satellite/grid-cell resolution may differ from hyper-local street-level sensors.
- Does not measure indoor air quality (cooking smoke, mold, ventilation).
- **Disclaimer:** Informational guidance only; not medical advice.

## Run Locally
```bash
git clone [https://github.com/Naina-261/aeroshield.git](https://github.com/Naina-261/aeroshield.git)
cd aeroshield
npm install
echo "GEMINI_API_KEY=your_key_here" > .env
echo "PORT=3000" >> .env
npm start