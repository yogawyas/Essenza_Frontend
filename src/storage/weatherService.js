import { createHttpFetch } from '../../backend/client/http';

const geocodingOrigin = 'https://geocoding-api.open-meteo.com';
const weatherOrigin = 'https://api.open-meteo.com';
const geocode = createHttpFetch({ baseUrl: geocodingOrigin, backoff: [] });
const forecast = createHttpFetch({ baseUrl: weatherOrigin, backoff: [] });
const CACHE_MS = 30 * 60 * 1000;
let lastWeather;

export function validCity(city) {
  return typeof city?.name === 'string' && city.name.trim() &&
    Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90 &&
    Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}

export async function searchWeatherCities(query, signal) {
  const url = geocodingOrigin + '/v1/search?count=6&language=en&name=' + encodeURIComponent(query.trim());
  const response = await geocode(url, { signal });
  if (!response.ok) throw new Error('City search unavailable.');
  const { results = [] } = await response.json();
  return results.filter(validCity).map(({ id, name, latitude, longitude, admin1, country }) =>
    ({ id, name, latitude, longitude, admin1, country }),
  );
}

export async function getCurrentWeather(city, signal) {
  if (!validCity(city)) throw new Error('Invalid location.');
  const key = city.latitude + ',' + city.longitude;
  if (lastWeather?.key === key && Date.now() - lastWeather.readAt < CACHE_MS) {
    return lastWeather.value;
  }
  const url = weatherOrigin + '/v1/forecast?latitude=' + city.latitude +
    '&longitude=' + city.longitude +
    '&current=temperature_2m,relative_humidity_2m,weather_code,is_day';
  const response = await forecast(url, { signal });
  if (!response.ok) throw new Error('Weather unavailable.');
  const { current } = await response.json();
  const value = {
    temperature: current?.temperature_2m,
    humidity: current?.relative_humidity_2m,
    code: current?.weather_code,
  };
  if (!Object.values(value).every(Number.isFinite)) throw new Error('Incomplete weather data.');
  const weather = { ...value, isDay: current.is_day !== 0 };
  lastWeather = { key, value: weather, readAt: Date.now() };
  return weather;
}

