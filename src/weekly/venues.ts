// The weekly venues, in picker order. A session's venue is stored as this
// display name; colours key off the lower-cased name via [data-venue] in
// weekly.css (Sundbyberg is pink).
export const venues = ['Frescati', 'Sollentuna', 'Sundbyberg'];

export function venueKey(venue: string) {
  return venue.trim().toLowerCase();
}

// Compact badge label for the phone session strip. Sollentuna and
// Sundbyberg share an initial, so Sundbyberg gets two letters.
export function shortVenueLabel(venue: string) {
  switch (venueKey(venue)) {
    case 'frescati':
      return 'F';
    case 'sollentuna':
      return 'S';
    case 'sundbyberg':
      return 'Su';
    default:
      return venue;
  }
}

export function isKnownVenue(venue: string) {
  return venues.some((v) => venueKey(v) === venueKey(venue));
}
