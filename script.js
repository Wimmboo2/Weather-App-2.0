// Replace this value with your own OpenWeatherMap API key before using the app.
const API_KEY = "1473222926228789b9e93d3bada57653";

// OpenWeatherMap endpoints used by this static app.
const GEO_ENDPOINT = "https://api.openweathermap.org/geo/1.0/direct";
const REVERSE_GEO_ENDPOINT = "https://api.openweathermap.org/geo/1.0/reverse";
const WEATHER_ENDPOINT = "https://api.openweathermap.org/data/2.5/weather";

// Sensible defaults for the first map render before a city search happens.
const DEFAULT_VIEW = {
  lat: 20,
  lon: 0,
  zoom: 2,
};

// Cache the DOM nodes we update often so the rest of the code stays tidy.
const elements = {
  searchForm: document.getElementById("searchForm"),
  cityInput: document.getElementById("cityInput"),
  searchButton: document.getElementById("searchButton"),
  feedback: document.getElementById("feedback"),
  weatherCard: document.getElementById("weatherCard"),
  cityName: document.getElementById("cityName"),
  locationMeta: document.getElementById("locationMeta"),
  temperatureValue: document.getElementById("temperatureValue"),
  conditionText: document.getElementById("conditionText"),
  humidityValue: document.getElementById("humidityValue"),
  windValue: document.getElementById("windValue"),
  feelsLikeValue: document.getElementById("feelsLikeValue"),
  coordinatesValue: document.getElementById("coordinatesValue"),
  updatedAt: document.getElementById("updatedAt"),
  weatherIcon: document.getElementById("weatherIcon"),
  mapCaption: document.getElementById("mapCaption"),
  mapPickToggle: document.getElementById("mapPickToggle"),
  mapPickBanner: document.getElementById("mapPickBanner"),
  mapPickCancel: document.getElementById("mapPickCancel"),
  mapContainer: document.getElementById("map"),
  unitButtons: document.querySelectorAll(".unit-button"),
};

// Keep app state in one place so toggles and re-renders stay predictable.
const state = {
  currentUnit: "celsius",
  currentWeather: null,
  currentPlace: null,
  map: null,
  marker: null,
  isPickingFromMap: false,
};

// A helper for turning two-letter country codes into friendlier labels.
const regionNames =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

// Set up the Leaflet map once on page load.
function initMap() {
  state.map = L.map("map", {
    zoomControl: true,
    attributionControl: true,
  }).setView([DEFAULT_VIEW.lat, DEFAULT_VIEW.lon], DEFAULT_VIEW.zoom);

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(state.map);
}

// Centralized feedback messaging keeps errors, loading states, and success states consistent.
function setFeedback(message, tone = "neutral") {
  elements.feedback.textContent = message;
  elements.feedback.className = "feedback";

  if (tone === "error") {
    elements.feedback.classList.add("is-error");
  }

  if (tone === "success") {
    elements.feedback.classList.add("is-success");
  }

  if (tone === "loading") {
    elements.feedback.classList.add("is-loading");
  }
}

// Toggle button visuals and accessibility state whenever the unit changes.
function syncUnitButtons() {
  elements.unitButtons.forEach((button) => {
    const isActive = button.dataset.unit === state.currentUnit;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

// OpenWeather returns temperature in Kelvin when no units parameter is passed.
function kelvinToCelsius(kelvin) {
  return kelvin - 273.15;
}

function kelvinToFahrenheit(kelvin) {
  return (kelvin - 273.15) * (9 / 5) + 32;
}

// Wind speed is returned in meters per second by default, so we convert it for display.
function formatWindSpeed(speedMetersPerSecond) {
  if (!Number.isFinite(speedMetersPerSecond)) {
    return "--";
  }

  if (state.currentUnit === "fahrenheit") {
    const mph = speedMetersPerSecond * 2.23694;
    return `${Math.round(mph)} mph`;
  }

  const kmh = speedMetersPerSecond * 3.6;
  return `${Math.round(kmh)} km/h`;
}

// Format temperature based on whichever unit button is active.
function formatTemperature(kelvin) {
  if (!Number.isFinite(kelvin)) {
    return "--";
  }

  const value =
    state.currentUnit === "fahrenheit"
      ? kelvinToFahrenheit(kelvin)
      : kelvinToCelsius(kelvin);

  const unitLabel = state.currentUnit === "fahrenheit" ? "\u00B0F" : "\u00B0C";
  return `${Math.round(value)}${unitLabel}`;
}

// Provide a readable country/state line under the main city heading.
function formatLocationMeta(place) {
  if (!place) {
    return "Your weather details will appear here.";
  }

  const countryName =
    regionNames && place.country
      ? regionNames.of(place.country)
      : place.country;

  return (
    [place.state, countryName].filter(Boolean).join(", ") || "Location found"
  );
}

// Show coordinates in a compact label that fits the detail card.
function formatCoordinates(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return "--";
  }

  return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
}

// Convert the Unix timestamp from OpenWeather into a friendly local string.
function formatUpdatedTime(timestampSeconds) {
  if (!Number.isFinite(timestampSeconds)) {
    return "No data loaded yet.";
  }

  return `Updated ${new Date(timestampSeconds * 1000).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  })}`;
}

// Re-trigger the load animation each time fresh weather data comes in.
function animateWeatherCard() {
  elements.weatherCard.classList.remove("animate-in");
  void elements.weatherCard.offsetWidth;
  elements.weatherCard.classList.add("animate-in");
}

// Render the current weather values into the card.
function renderWeather() {
  if (!state.currentWeather || !state.currentPlace) {
    return;
  }

  const { main, weather, wind, dt, coord } = state.currentWeather;
  const primaryWeather = weather?.[0] || {};

  elements.cityName.textContent = state.currentPlace.name;
  elements.locationMeta.textContent = formatLocationMeta(state.currentPlace);
  elements.temperatureValue.textContent = formatTemperature(main?.temp);
  elements.conditionText.textContent =
    primaryWeather.description ||
    primaryWeather.main ||
    "Current conditions unavailable";
  elements.humidityValue.textContent = Number.isFinite(main?.humidity)
    ? `${main.humidity}%`
    : "--";
  elements.windValue.textContent = formatWindSpeed(wind?.speed);
  elements.feelsLikeValue.textContent = formatTemperature(main?.feels_like);
  elements.coordinatesValue.textContent = formatCoordinates(
    coord?.lat,
    coord?.lon,
  );
  elements.updatedAt.textContent = formatUpdatedTime(dt);

  if (primaryWeather.icon) {
    elements.weatherIcon.src = `https://openweathermap.org/img/wn/${primaryWeather.icon}@2x.png`;
    elements.weatherIcon.alt = primaryWeather.description || "Weather icon";
    elements.weatherIcon.hidden = false;
  } else {
    elements.weatherIcon.hidden = true;
  }

  animateWeatherCard();
}

// Center the map on the selected city and update the marker popup.
function updateMap(place, weatherData) {
  const lat = place.lat;
  const lon = place.lon;
  const condition = weatherData.weather?.[0]?.description || "Current weather";
  const popupHtml = `
    <strong>${place.name}</strong><br />
    ${formatLocationMeta(place)}<br />
    ${condition}
  `;

  if (!state.marker) {
    state.marker = L.marker([lat, lon]).addTo(state.map);
  } else {
    state.marker.setLatLng([lat, lon]);
  }

  state.marker.bindPopup(popupHtml).openPopup();
  state.map.flyTo([lat, lon], 10, {
    animate: true,
    duration: 1.25,
  });

  elements.mapCaption.textContent = `Centered on ${place.name} | ${formatCoordinates(lat, lon)}`;
}

// Shared fetch helper so network failures and API failures return useful errors.
async function fetchJson(url) {
  const response = await fetch(url);
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.message || "The weather service request failed.");
  }

  return payload;
}

// Step one: turn a city name into latitude and longitude.
async function fetchCoordinates(query) {
  const url = `${GEO_ENDPOINT}?q=${encodeURIComponent(query)}&limit=1&appid=${API_KEY}`;
  const results = await fetchJson(url);

  if (!Array.isArray(results) || results.length === 0) {
    throw new Error("City not found. Try a more specific search.");
  }

  return results[0];
}

// Step two: use those coordinates to request the live current weather.
async function fetchWeather(lat, lon) {
  const url = `${WEATHER_ENDPOINT}?lat=${lat}&lon=${lon}&appid=${API_KEY}`;
  return fetchJson(url);
}

// Reverse-geocode coordinates into a place name (best-effort).
async function reverseGeocode(lat, lon) {
  const url = `${REVERSE_GEO_ENDPOINT}?lat=${lat}&lon=${lon}&limit=1&appid=${API_KEY}`;
  try {
    const results = await fetchJson(url);
    if (Array.isArray(results) && results.length > 0) {
      return results[0];
    }
  } catch (_) {
    // Reverse geocoding is best-effort — fall through to null.
  }
  return null;
}

// Lock the UI during searches so the user gets a clear loading state.
function setLoading(isLoading) {
  elements.searchButton.disabled = isLoading;
  elements.searchButton.textContent = isLoading
    ? "Searching..."
    : "Track Weather";
}

// Handle the full search flow from city text to weather card and map update.
async function handleSearch(query) {
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    setFeedback("Type a city name before searching.", "error");
    elements.cityInput.focus();
    return;
  }

  if (!API_KEY || API_KEY === "YOUR_API_KEY") {
    setFeedback(
      "Add your OpenWeatherMap API key at the top of script.js before searching.",
      "error",
    );
    return;
  }

  setLoading(true);
  setFeedback(`Searching for ${trimmedQuery}...`, "loading");

  try {
    const place = await fetchCoordinates(trimmedQuery);
    const weatherData = await fetchWeather(place.lat, place.lon);

    state.currentPlace = place;
    state.currentWeather = weatherData;

    renderWeather();
    updateMap(place, weatherData);
    setFeedback(`Showing weather for ${place.name}.`, "success");
  } catch (error) {
    setFeedback(
      error.message || "Unable to load weather data right now.",
      "error",
    );
  } finally {
    setLoading(false);
  }
}

// Re-render the weather card when the user switches between Celsius and Fahrenheit.
function handleUnitChange(nextUnit) {
  state.currentUnit = nextUnit;
  syncUnitButtons();

  if (state.currentWeather) {
    renderWeather();
  }
}

// ---- Map-pick mode ------------------------------------------------

// Toggle the visual state of map-pick mode.
function setMapPickMode(enabled) {
  state.isPickingFromMap = enabled;
  elements.mapPickBanner.hidden = !enabled;
  elements.mapPickToggle.classList.toggle("is-active", enabled);
  elements.mapContainer.classList.toggle("is-picking", enabled);
  elements.mapPickToggle.textContent = enabled
    ? "✕ Cancel Picking"
    : "\uD83D\uDCCD Pick from Map";
}

// Handle a click on the map while pick mode is active.
async function handleMapClick(event) {
  if (!state.isPickingFromMap) return;

  const { lat, lng: lon } = event.latlng;

  // Basic bounds check.
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    setFeedback("Invalid coordinates. Try clicking on land or water.", "error");
    return;
  }

  // Exit pick mode immediately so subsequent clicks are ignored.
  setMapPickMode(false);
  setLoading(true);
  setFeedback(
    `Fetching weather for ${lat.toFixed(2)}, ${lon.toFixed(2)}...`,
    "loading",
  );

  try {
    // Fetch weather and reverse-geocode in parallel.
    const [weatherData, geoPlace] = await Promise.all([
      fetchWeather(lat, lon),
      reverseGeocode(lat, lon),
    ]);

    // Build a place object compatible with the existing state shape.
    const place = geoPlace || {
      name: `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      lat,
      lon,
      country: "",
      state: "",
    };

    state.currentPlace = place;
    state.currentWeather = weatherData;

    renderWeather();
    updateMap(place, weatherData);
    setFeedback(`Showing weather for ${place.name}.`, "success");
  } catch (error) {
    setFeedback(
      error.message || "Unable to load weather for that location.",
      "error",
    );
  } finally {
    setLoading(false);
  }
}

// Wire up event listeners once the DOM and Leaflet script are available.
function initApp() {
  initMap();
  syncUnitButtons();

  elements.searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleSearch(elements.cityInput.value);
  });

  elements.unitButtons.forEach((button) => {
    button.addEventListener("click", () => {
      handleUnitChange(button.dataset.unit);
    });
  });

  // Map-pick toggle button.
  elements.mapPickToggle.addEventListener("click", () => {
    setMapPickMode(!state.isPickingFromMap);
  });

  // Cancel button inside the map banner.
  elements.mapPickCancel.addEventListener("click", () => {
    setMapPickMode(false);
  });

  // Listen for map clicks.
  state.map.on("click", handleMapClick);
}

initApp();
