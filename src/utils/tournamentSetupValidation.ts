// Creation and editing use the same limits and compare local schedule fields at minute precision.
export const MAX_TOURNAMENT_COURTS = 12;

export function tournamentSetupError(courts: string, startDate: string, startTime: string, endDate: string, endTime: string, maxCourts = MAX_TOURNAMENT_COURTS) {
  const count = Number(courts);
  if (!Number.isInteger(count) || count < 1 || count > maxCourts) return `Choose between 1 and ${maxCourts} courts.`;
  if (!startDate || !startTime) return 'Choose a tournament start date and time.';
  if (endDate && (!endTime || `${endDate}T${endTime}` <= `${startDate}T${startTime}`)) {
    return 'Choose an end time after the tournament starts.';
  }
}
