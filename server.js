import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// WHO 2021 Global Air Quality Guidelines (24-hour / 8-hour limits in µg/m³)
const WHO_LIMITS = {
  pm2_5: 15,            // 24-hour mean
  pm10: 45,             // 24-hour mean
  nitrogen_dioxide: 25, // 24-hour mean
  ozone: 100            // 8-hour mean
};

function findBestWindow(hourly) {
  const hours = hourly.time.slice(0, 24);
  const pm25 = hourly.pm2_5.slice(0, 24);
  const aqi = hourly.us_aqi.slice(0, 24);

  let bestIdx = 0;
  let minScore = Infinity;

  for (let i = 0; i < hours.length; i++) {
    if (pm25[i] == null) continue;
    if (pm25[i] < minScore) {
      minScore = pm25[i];
      bestIdx = i;
    }
  }

  const timeStr = hours[bestIdx].split("T")[1] || hours[bestIdx];
  return {
    time: timeStr,
    pm2_5: pm25[bestIdx],
    us_aqi: aqi[bestIdx]
  };
}

async function fetchCityAirQuality(cityName) {
  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName.trim())}&count=1&language=en&format=json`
  );
  const geoData = await geoRes.json();
  if (!geoData.results || geoData.results.length === 0) {
    return null;
  }

  const loc = geoData.results[0];
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.latitude}&longitude=${loc.longitude}&current=pm2_5,pm10,us_aqi,ozone,nitrogen_dioxide&hourly=pm2_5,pm10,ozone,nitrogen_dioxide,uv_index,us_aqi&timezone=auto&forecast_days=1`;
  const aqRes = await fetch(aqUrl);
  const aqData = await aqRes.json();

  const current = aqData.current;
  const bestWindow = findBestWindow(aqData.hourly);
  const whoRatios = {
    pm2_5: current.pm2_5 != null ? +(current.pm2_5 / WHO_LIMITS.pm2_5).toFixed(1) : null,
    pm10: current.pm10 != null ? +(current.pm10 / WHO_LIMITS.pm10).toFixed(1) : null,
    nitrogen_dioxide: current.nitrogen_dioxide != null ? +(current.nitrogen_dioxide / WHO_LIMITS.nitrogen_dioxide).toFixed(1) : null,
    ozone: current.ozone != null ? +(current.ozone / WHO_LIMITS.ozone).toFixed(1) : null
  };

  return {
    location: {
      name: loc.name,
      country: loc.country || "",
      latitude: loc.latitude,
      longitude: loc.longitude
    },
    current,
    whoLimits: WHO_LIMITS,
    whoRatios,
    bestWindow,
    hourly: {
      time: aqData.hourly.time.slice(0, 24),
      pm2_5: aqData.hourly.pm2_5.slice(0, 24),
      us_aqi: aqData.hourly.us_aqi.slice(0, 24)
    }
  };
}

function buildFallbackAdvice(loc, persona, current, whoRatios, bestWindow) {
  const pm = current.pm2_5 ?? 0;
  const ratio = whoRatios.pm2_5 ?? 0;
  let risk_level = "Low";
  if (pm > 55) risk_level = "Severe";
  else if (pm > 35) risk_level = "High";
  else if (pm > 15) risk_level = "Moderate";

  return {
    risk_level,
    headline: `${risk_level} exposure in ${loc.name} — plan around ${bestWindow.time}`,
    summary: `Current PM2.5 is ${pm} µg/m³ (${ratio}x the WHO 2021 24-hour guideline of 15 µg/m³). For ${persona}, shifting strenuous outdoor activity toward ${bestWindow.time} (${bestWindow.pm2_5} µg/m³) minimizes particulate exposure.`,
    action_items: [
      `Schedule essential outdoor tasks near ${bestWindow.time} when forecasted PM2.5 dips to ${bestWindow.pm2_5} µg/m³.`,
      pm > 15
        ? "Wear a properly fitted N95/FFP2 respirator during outdoor commutes or work shifts."
        : "Standard outdoor activities are generally safe; stay hydrated and monitor changes.",
      "Keep windows closed during peak pollution hours and ventilate indoors during the lowest-exposure window.",
      `Tailor precautions for ${persona}: reduce prolonged exertion if experiencing coughing, irritation, or fatigue.`
    ],
    disclaimer:
      "Informational guidance only based on Open-Meteo data and WHO 2021 Air Quality Guidelines. Not medical advice."
  };
}

async function generateAdviceWithFallback(prompt, fallbackArgs) {
  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-2.5-flash-lite"];
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });
      const text = (response.text || "").replace(/```json|```/g, "").trim();
      return JSON.parse(text);
    } catch (err) {
      console.warn(`Model ${model} unavailable (${err.status || err.message}), trying next...`);
    }
  }
  return buildFallbackAdvice(...fallbackArgs);
}

app.post("/api/analyze", async (req, res) => {
  try {
    const { city, compareCity, persona } = req.body;
    if (!city || !city.trim()) {
      return res.status(400).json({ error: "Please enter a city name." });
    }

    const primaryData = await fetchCityAirQuality(city);
    if (!primaryData) {
      return res.status(404).json({ error: "City not found. Try a major city name." });
    }

    let comparison = null;
    if (compareCity && compareCity.trim()) {
      comparison = await fetchCityAirQuality(compareCity);
    }

    const { location: loc, current, whoRatios, bestWindow } = primaryData;
    const userPersona = persona || "General Outdoor Commuter";

    const prompt = `
You are AeroShield, an evidence-based environmental health assistant.
Location: ${loc.name}, ${loc.country || ""}
User Persona: ${userPersona}
Live Pollutants (µg/m³):
- PM2.5: ${current.pm2_5} (WHO 24h limit: 15 µg/m³ -> ${whoRatios.pm2_5}x)
- PM10: ${current.pm10} (WHO 24h limit: 45 µg/m³ -> ${whoRatios.pm10}x)
- NO2: ${current.nitrogen_dioxide} (WHO 24h limit: 25 µg/m³ -> ${whoRatios.nitrogen_dioxide}x)
- Ozone: ${current.ozone} (WHO 8h limit: 100 µg/m³ -> ${whoRatios.ozone}x)
- US AQI: ${current.us_aqi}
Lowest-exposure hour today (computed from Open-Meteo 24h forecast): ${bestWindow.time} (PM2.5: ${bestWindow.pm2_5} µg/m³, US AQI: ${bestWindow.us_aqi}).

Return ONLY valid JSON with these exact keys:
{
  "risk_level": "Low" | "Moderate" | "High" | "Severe",
  "headline": "One crisp 8-12 word takeaway for this persona",
  "summary": "2 concise sentences referencing the exact WHO 2021 multiplier.",
  "action_items": ["4 short, concrete, practical steps tailored to this persona"],
  "disclaimer": "Informational guidance only based on Open-Meteo data and WHO 2021 Air Quality Guidelines. Not medical advice."
}
`;

    const advice = await generateAdviceWithFallback(prompt, [
      loc,
      userPersona,
      current,
      whoRatios,
      bestWindow
    ]);

    res.json({
      ...primaryData,
      persona: userPersona,
      advice,
      comparison
    });
  } catch (err) {
    console.error("Analyze error:", err);
    res.status(500).json({ error: "Failed to fetch air quality or generate guidance." });
  }
});

app.listen(PORT, () => {
  console.log(`AeroShield running at http://localhost:${PORT}`);
});