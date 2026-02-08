import { useParams, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useCourtStore } from '../stores/courtStore';
import { useToastStore } from '../stores/toastStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { useState, useEffect } from 'react';

export function TournamentSetupPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => id ? s.tournaments[id] : undefined);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { createCourts, getCourtsByTournament, deleteCourtsByTournament } = useCourtStore();
  const addToast = useToastStore((s) => s.addToast);

  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [venue, setVenue] = useState('');
  const [courts, setCourts] = useState('2');
  const [pts, setPts] = useState('21');
  const [numSets, setNumSets] = useState('3');
  const [deuce, setDeuce] = useState('standard');
  const [thirdPlace, setThirdPlace] = useState(true);
  const [numGroups, setNumGroups] = useState('0');

  useEffect(() => {
    if (!tournament) return;
    setName(tournament.name); setDate(tournament.date); setVenue(tournament.venue);
    setCourts(String(tournament.numberOfCourts)); setPts(String(tournament.settings.pointsPerSet));
    setNumSets(String(tournament.settings.numberOfSets)); setDeuce(tournament.settings.deuceRule);
    setThirdPlace(tournament.settings.thirdPlacePlayoff);
    setNumGroups(String(tournament.settings.numberOfGroups || 0));
  }, [tournament]);

  if (!tournament || !id) return null;

  const handleSave = () => {
    updateTournament(id, { name, date, venue, numberOfCourts: parseInt(courts),
      settings: { pointsPerSet: parseInt(pts), numberOfSets: parseInt(numSets), deuceRule: deuce as any, pairsAdvancingPerGroup: 2, thirdPlacePlayoff: thirdPlace, numberOfGroups: parseInt(numGroups) || 0 } });
    const ex = getCourtsByTournament(id);
    if (ex.length !== parseInt(courts)) { deleteCourtsByTournament(id); createCourts(id, parseInt(courts)); }
    else if (ex.length === 0) createCourts(id, parseInt(courts));
    if (tournament.status === 'setup') setStatus(id, 'registration');
    addToast({ type: 'success', message: 'Tournament settings saved' });
  };

  return (
    <div className="space-y-6">
      <div><h2 className="text-2xl font-bold text-slate-900">Tournament Settings</h2>
        <p className="text-slate-500 mt-1">Configure your tournament details and rules</p></div>
      <Card>
        <CardHeader title="General Information" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Input label="Tournament Name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input label="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. City Sports Hall" />
          <Input label="Number of Courts" type="number" min="1" max="10" value={courts} onChange={(e) => setCourts(e.target.value)} />
          <Select label="Number of Groups" value={numGroups} onChange={(e) => setNumGroups(e.target.value)}
            options={[
              {value:'0',label:'Auto (recommended)'},
              {value:'2',label:'2 groups'},
              {value:'3',label:'3 groups'},
              {value:'4',label:'4 groups'},
              {value:'5',label:'5 groups'},
              {value:'6',label:'6 groups'},
              {value:'7',label:'7 groups'},
              {value:'8',label:'8 groups'},
              {value:'9',label:'9 groups'},
              {value:'10',label:'10 groups'},
              {value:'11',label:'11 groups'},
              {value:'12',label:'12 groups'},
            ]} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Match Rules" subtitle="Standard badminton doubles rules" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Points per Set" value={pts} onChange={(e) => setPts(e.target.value)}
            options={[{value:'11',label:'11 points'},{value:'15',label:'15 points'},{value:'21',label:'21 points'}]} />
          <Select label="Sets per Match" value={numSets} onChange={(e) => setNumSets(e.target.value)}
            options={[{value:'1',label:'Single set'},{value:'3',label:'Best of 3'},{value:'5',label:'Best of 5'}]} />
          <Select label="Deuce Rule" value={deuce} onChange={(e) => setDeuce(e.target.value)}
            options={[{value:'standard',label:'Standard (2pt lead, cap 30)'},{value:'no_deuce',label:'No deuce'}]} />
        </div>
        <label className="flex items-center gap-2.5 mt-4 cursor-pointer">
          <input type="checkbox" checked={thirdPlace} onChange={(e) => setThirdPlace(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500" />
          <span className="text-sm text-slate-700">Include 3rd place playoff</span>
        </label>
      </Card>
      <div className="flex items-center gap-4">
        <Button onClick={handleSave}>Save Settings</Button>
        <Button variant="secondary" onClick={() => navigate(`/tournament/${id}/registration`)}>Go to Registration →</Button>
      </div>
    </div>
  );
}
