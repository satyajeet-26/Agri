import { getDb } from "@/lib/db";
import { getDateInIndia, getFertilizerScheduledDate, getSprayScheduledDate } from "@/lib/schedule-date";
import { getScheduleDayNumber } from "@/lib/schedule-progress";
import { FarmerAiContext } from "@/types/ai";

async function fetchFarmerWeather(farmer: {
  village: string;
  taluka: string;
  district: string;
  state: string;
}): Promise<Record<string, unknown> | null> {
  const searchName = [farmer.village, farmer.taluka, farmer.district]
    .find((value) => value.trim())?.trim();
  if (!searchName) return null;

  try {
    const geocodeUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
    geocodeUrl.searchParams.set("name", searchName);
    geocodeUrl.searchParams.set("count", "10");
    geocodeUrl.searchParams.set("language", "en");
    geocodeUrl.searchParams.set("countryCode", "IN");

    const geocodeResponse = await fetch(geocodeUrl, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!geocodeResponse.ok) return null;
    const geocode = (await geocodeResponse.json()) as {
      results?: Array<{
        name?: string;
        latitude?: number;
        longitude?: number;
        admin1?: string;
        admin2?: string;
        admin3?: string;
      }>;
    };
    const location = geocode.results?.find(
      (entry) =>
        typeof entry.latitude === "number" &&
        typeof entry.longitude === "number"
    );
    if (!location) return null;

    const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
    weatherUrl.searchParams.set("latitude", String(location.latitude));
    weatherUrl.searchParams.set("longitude", String(location.longitude));
    weatherUrl.searchParams.set(
      "current",
      "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m"
    );
    weatherUrl.searchParams.set(
      "daily",
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum"
    );
    weatherUrl.searchParams.set("timezone", "Asia/Kolkata");
    weatherUrl.searchParams.set("forecast_days", "3");

    const weatherResponse = await fetch(weatherUrl, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!weatherResponse.ok) return null;
    const weather = (await weatherResponse.json()) as Record<string, unknown>;
    return {
      location: [location.name, location.admin3, location.admin2, location.admin1]
        .filter((value, index, values) => value && values.indexOf(value) === index)
        .join(", "),
      source: "Open-Meteo",
      ...weather,
    };
  } catch {
    return null;
  }
}

export async function buildFarmerAiContext(
  farmerId: string
): Promise<FarmerAiContext> {
  const db = await getDb();
  const farmer = db.farmers.find((entry) => entry.id === farmerId);
  if (!farmer) {
    throw new Error("Farmer account not found.");
  }

  const today = getDateInIndia();
  const unavailable: string[] = [];
  if (!farmer.village) unavailable.push("saved village");
  if (farmer.plots.length === 0) unavailable.push("plots");

  const plots = farmer.plots
    .filter((plot) => plot.isActive !== false)
    .map((plot) => {
      const progress = db.scheduleProgress.find(
        (entry) =>
          entry.farmerId === farmer.id &&
          entry.plotId === plot.id &&
          entry.cropId === plot.cropName
      );
      const releasedDays = progress?.totalDaysReleased || 0;
      const scheduleStatus: "NOT_RELEASED" | "ACTIVE" | "COMPLETED" =
        progress?.status ||
        (releasedDays > 0 ? "ACTIVE" : "NOT_RELEASED");
      const currentCropDay = getScheduleDayNumber(
        progress?.scheduleStartDate || plot.sowingDate,
        today
      );

      const pendingSprays = plot.spraySchedule
        .filter(
          (item) =>
            item.day <= releasedDays &&
            !item.isCompleted &&
            getSprayScheduledDate(plot, item)
        )
        .map((item) => ({
          day: item.day,
          date: getSprayScheduledDate(plot, item),
          time: item.time,
          medicine: item.medicineName,
          quantity: `${item.quantity} ${item.unit}`,
          water: item.waterQuantity,
          note: item.note,
        }));
      const pendingFertilizers = plot.fertilizerSchedule
        .filter(
          (item) =>
            item.day <= releasedDays &&
            !item.isCompleted &&
            getFertilizerScheduledDate(plot, item)
        )
        .map((item) => ({
          day: item.day,
          date: getFertilizerScheduledDate(plot, item),
          stage: item.stage,
          fertilizer: item.fertilizerName,
          quantity: `${item.quantity} ${item.unit}`,
          method: item.applicationMethod,
          note: item.note,
        }));

      return {
        id: plot.id,
        name: plot.plotName,
        cropName: plot.cropName,
        sowingDate: plot.sowingDate,
        area: `${plot.areaAcre} acre ${plot.areaGuntha} guntha`,
        currentCropDay,
        releasedDays,
        scheduleStatus,
        pendingSprays,
        pendingFertilizers,
        completedSprays: plot.spraySchedule
          .filter((item) => item.day <= releasedDays && item.isCompleted)
          .map((item) => ({
            day: item.day,
            date: getSprayScheduledDate(plot, item),
            medicine: item.medicineName,
            quantity: `${item.quantity} ${item.unit}`,
          })),
        completedFertilizers: plot.fertilizerSchedule
          .filter((item) => item.day <= releasedDays && item.isCompleted)
          .map((item) => ({
            day: item.day,
            date: getFertilizerScheduledDate(plot, item),
            fertilizer: item.fertilizerName,
            quantity: `${item.quantity} ${item.unit}`,
          })),
      };
    });

  const diaryEntries = (db.farmDiaryEntries || [])
    .filter((entry) => entry.farmerId === farmer.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const recentEntries = diaryEntries.slice(0, 30).map((entry) => ({
    date: entry.date,
    plotId: entry.plotId,
    cropName: entry.cropName,
    activityType: entry.activityType,
    description: entry.description,
    productName: entry.productName,
    quantity: entry.quantity,
    unit: entry.unit,
    labourCost: entry.labourCost,
    productCost: entry.productCost,
    otherExpenses: entry.otherExpenses,
    totalExpense: entry.totalExpense,
    notes: entry.notes,
  }));
  const totalExpense = diaryEntries.reduce(
    (sum, entry) => sum + (entry.totalExpense || 0),
    0
  );
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
  const recentExpense = diaryEntries
    .filter((entry) => entry.date >= thirtyDaysAgo.toISOString().slice(0, 10))
    .reduce((sum, entry) => sum + (entry.totalExpense || 0), 0);

  const marketRates = (db.marketRates || [])
    .filter(
      (rate) =>
        rate.status === "PUBLISHED" &&
        (!farmer.district ||
          !rate.district ||
          rate.district.toLowerCase() === farmer.district.toLowerCase())
    )
    .sort((a, b) => b.rateDate.localeCompare(a.rateDate))
    .slice(0, 20)
    .map((rate) => ({
      cropName: rate.cropName,
      cropVariety: rate.cropVariety,
      district: rate.district,
      marketName: rate.marketName,
      rateUnit: rate.rateUnit,
      minimumPrice: rate.minimumPrice,
      maximumPrice: rate.maximumPrice,
      modalPrice: rate.modalPrice,
      rateDate: rate.rateDate,
    }));

  const weather = await fetchFarmerWeather(farmer);
  if (!weather) unavailable.push("live weather");

  return {
    generatedAt: new Date().toISOString(),
    farmer: {
      id: farmer.id,
      name: farmer.name,
      village: farmer.village,
      taluka: farmer.taluka,
      district: farmer.district,
      state: farmer.state,
    },
    plots,
    diary: {
      recentEntries,
      totalExpense,
      recentExpense,
    },
    marketRates,
    weather,
    unavailable,
  };
}
