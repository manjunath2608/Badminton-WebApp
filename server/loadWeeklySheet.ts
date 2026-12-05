import readWorkbook from 'read-excel-file/node';
import { readSchedule } from '../src/weekly/readSchedule.js';

export async function loadWeeklySheet() {
  const response = await fetch(
    'https://docs.google.com/spreadsheets/d/1Xv_ZSu9E8JVEmGbIudERfU3qJKRVZaogm19-D2VoSVA/export?format=xlsx',
    { signal: AbortSignal.timeout(15000) },
  );
  if (!response.ok) throw Error('Workbook unavailable');
  const sheets = await readWorkbook(Buffer.from(await response.arrayBuffer()));
  return readSchedule(sheets);
}
