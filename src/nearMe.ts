import areaBounds from './areaBounds.json';
import { hasCafeName } from './cafeName';
import { areaVenues, loadArea, metres, origins, picks, place, type Venue } from './places';

const radius = 3000;
const earthRadius = 6371000;
const radians = Math.PI / 180;

type NearbyCafe = { id: string; name: string; label: string; distance: string };

export type NearbyResult = {
  hits: NearbyCafe[];
  failedAreaCodes: string[];
  allAreasFailed: boolean;
  retry?: () => Promise<NearbyResult>;
};

function currentPosition(): Promise<GeolocationCoordinates> {
  const geolocation = typeof window === 'undefined' ? undefined : window.navigator.geolocation;
  if (!geolocation) return Promise.reject(new Error('이 브라우저에서 위치를 확인할 수 없어요.'));

  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    geolocation.getCurrentPosition(
      ({ coords }) => resolve(coords),
      (error) => reject(error),
      { maximumAge: 0, timeout: 10000 },
    );
  }).catch((error: { code?: number } | undefined) => {
    if (error?.code === 1) throw new Error('브라우저에서 위치 권한을 허용해 주세요.');
    if (error?.code === 3) throw new Error('위치 확인 시간이 지났어요. 다시 시도해 주세요.');
    throw new Error('현재 위치를 확인할 수 없어요.');
  });
}

function straightLineDistance(lat: number, lon: number, venue: Venue) {
  const half =
    Math.sin(((venue.lat - lat) * radians) / 2) ** 2 +
    Math.cos(lat * radians) *
      Math.cos(venue.lat * radians) *
      Math.sin(((venue.lon - lon) * radians) / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(Math.min(1, half)));
}

export async function findNearby(base: string): Promise<NearbyResult> {
  const { latitude: lat, longitude: lon } = await currentPosition();
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
    throw new Error('현재 위치를 확인할 수 없어요.');
  }

  const angularRadius = radius / earthRadius;
  const latDelta = angularRadius / radians;
  const lonDelta =
    Math.abs(lat) + latDelta >= 90
      ? 180
      : Math.asin(Math.sin(angularRadius) / Math.cos(lat * radians)) / radians;
  const codes = Object.entries(areaBounds)
    .filter(([, [south, west, north, east]]) => {
      // The regional boxes cover Korean venues and do not cross the date line.
      return (
        south <= lat + latDelta &&
        north >= lat - latDelta &&
        west <= lon + lonDelta &&
        east >= lon - lonDelta
      );
    })
    .map(([code]) => code);

  async function search(pendingCodes: string[]): Promise<NearbyResult> {
    // Coordinates stay in this search session. Requests contain only static file paths.
    const results = await Promise.allSettled(pendingCodes.map(async (code) => loadArea(base, code)));
    const failedAreaCodes = pendingCodes.filter((_, index) => results[index].status === 'rejected');
    const failedAreas = new Set(failedAreaCodes);
    const loadedCodes = codes.filter((code) => !failedAreas.has(code));
    const hits = [...origins, ...picks, ...loadedCodes.flatMap(areaVenues)]
      .map((id) => place(id))
      .filter((venue) => hasCafeName(venue.name))
      .map((venue) => ({ venue, distance: straightLineDistance(lat, lon, venue) }))
      .filter((entry) => entry.distance <= radius)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 10)
      .map(({ venue, distance }) => ({
        id: venue.id,
        name: venue.name,
        label: venue.fullAddr,
        distance: metres(distance),
      }));

    return {
      hits,
      failedAreaCodes: [...failedAreaCodes],
      allAreasFailed: codes.length > 0 && loadedCodes.length === 0,
      retry: failedAreaCodes.length ? () => search(failedAreaCodes) : undefined,
    };
  }

  return search(codes);
}
