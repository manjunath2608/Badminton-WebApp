import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { LinkButton } from '../components/common/LinkButton';
import { Modal } from '../components/common/Modal';
import { ActionRow } from '../components/common/ActionRow';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { AccordionSection, BP, PageContainer, SectionCard, useIsAtLeast } from '../components/layout/index';
import { getActiveTournamentMatches } from '../components/today/activeMatches';
import { generateQRCodeDataURL } from '../utils/qrCode';
import { buildPublicLinks, copyTextToClipboard, getPublicRootTournamentId, getAppBaseUrl, shareOrCopyLink } from '../utils/shareLinks';
import { useMemo, useState, type ReactNode } from 'react';
import { formatMatchSchedule, formatMatchScoreLine, formatMatchStatus } from '../utils/formatters';
import { exportResultsCSV, exportScheduleCSV } from '../utils/printExport';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import type { Match } from '../types';
import { useToastStore } from '../stores/toastStore';
import { CalendarClock, ClipboardCheck, Download, QrCode, Printer, Share2, ShieldAlert, Smartphone } from 'lucide-react';
import { usePermissions } from '../hooks/usePermissions';

interface ShareLink {
  key: string;
  label: string;
  desc: string;
  url: string;
}

function CopyOpenButtons({ link, copied, onCopy, size = 'lg' }: { link: ShareLink; copied: boolean; onCopy: () => void; size?: 'md' | 'lg' }) {
  return (
    <ActionRow>
      <Button size={size} variant={copied ? 'success' : 'secondary'} onClick={onCopy}>
        {copied ? 'Copied!' : 'Copy link'}
      </Button>
      <LinkButton href={link.url} target="_blank" variant="secondary" size={size} aria-label={`Open ${link.label}`}>
        Open
      </LinkButton>
    </ActionRow>
  );
}

function LinkCard({ link, icon, qr, copied, onCopy, badge }: {
  link: ShareLink; icon: ReactNode; qr: string; copied: boolean; onCopy: () => void; badge: ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-start gap-3 sm:gap-4">
        <img src={qr} alt={`QR for ${link.label}`} width={80} height={80} className="h-20 w-20 shrink-0 rounded-lg border border-slate-200" />
        <div className="min-w-0 flex-1">
          <h3 className="type-section-title flex items-center gap-2">
            <span className="shrink-0 text-primary-700" aria-hidden="true">{icon}</span>
            {link.label}
          </h3>
          <div className="mt-1">{badge}</div>
          <p className="type-body mt-1.5 text-slate-600">{link.desc}</p>
        </div>
      </div>
      <div className="mt-4">
        <CopyOpenButtons link={link} copied={copied} onCopy={onCopy} />
      </div>
    </Card>
  );
}

export function SharePage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournament = useTournamentStore((s) => (tid ? s.tournaments[tid] : undefined));
  const { getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const { getGroupsByTournament } = useGroupStore();
  const { getCourtsByTournament } = useCourtStore();
  const addToast = useToastStore((s) => s.addToast);
  const { canShareTournament } = usePermissions();
  const [copied, setCopied] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const inlinePoster = useIsAtLeast(BP.lg);

  const tournaments = useTournamentStore((s) => s.tournaments);
  const baseUrl = getAppBaseUrl();
  // Public links address the parent event for category child tournaments (the public snapshot is published per parent event).
  const publicRootId = tid ? getPublicRootTournamentId(tournaments, tid) : '';
  const publicLinks = buildPublicLinks(publicRootId, baseUrl);
  const isCategoryChild = !!tid && publicRootId !== tid;

  const spectator: ShareLink = useMemo(() => ({
    key: 'spectator',
    label: 'Spectator view',
    desc: 'Public view, no login: teams, groups, schedule, standings and live scores.',
    url: publicLinks.follow,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [baseUrl, publicRootId]);
  const registration: ShareLink = useMemo(() => ({
    key: 'registration',
    label: 'Registration & check-in',
    desc: 'Public portal, no login: captains request entry or confirm they have arrived.',
    url: publicLinks.join,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [baseUrl, publicRootId]);
  const printLink: ShareLink = useMemo(() => ({
    key: 'print',
    label: 'Print bracket',
    desc: 'Public print-ready bracket, schedule and standings.',
    url: publicLinks.print,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [baseUrl, publicRootId]);
  const organizerLinks: ShareLink[] = useMemo(() => (tid ? [
    { key: 'dashboard', label: 'Organizer dashboard', desc: 'Management controls and operational tools.', url: `${baseUrl}#/tournament/${tid}/dashboard` },
    { key: 'stats', label: 'Statistics', desc: 'Team stats and match history.', url: `${baseUrl}#/tournament/${tid}/stats` },
  ] : []), [tid, baseUrl]);

  const spectatorQr = useMemo(() => generateQRCodeDataURL(spectator.url, 3), [spectator.url]);
  const registrationQr = useMemo(() => generateQRCodeDataURL(registration.url, 3), [registration.url]);
  const posterQr = useMemo(() => generateQRCodeDataURL(spectator.url, 8), [spectator.url]);

  if (!tid || !tournament) return null;

  if (!canShareTournament) {
    return (
      <PageContainer width="medium">
        <PageHeader
          title="Share"
          description="Only owners, admins, and editors can create organizer share links and QR codes."
        />
        <Card className="py-12 text-center">
          <ShieldAlert size={42} className="mx-auto mb-4 text-slate-400" aria-hidden="true" />
          <h3 className="type-section-title mb-2">Sharing is unavailable for this role</h3>
          <p className="type-body text-slate-500">You can still view tournament pages your role is allowed to access.</p>
        </Card>
      </PageContainer>
    );
  }

  // A multi-category event has no matches, teams or courts of its own: counts and exports cover its categories.
  const scope = [tournament, ...Object.values(tournaments).filter((candidate) => candidate.parentTournamentId === tid)];
  const isMultiCategory = scope.length > 1;
  const allMatches = scope.flatMap((member) => getMatchesByTournament(member.id));
  const pairs = scope.flatMap((member) => getPairsByTournament(member.id));
  const courts = scope.flatMap((member) => getCourtsByTournament(member.id));
  const stageLabelFor = (m: Match) => {
    const owner = tournaments[m.tournamentId] ?? tournament;
    const stage = getMatchStageLabel(m, owner);
    return isMultiCategory && owner.categoryLabel ? `${owner.categoryLabel} · ${stage}` : stage;
  };
  const completedMatches = allMatches.filter((m) => m.status === 'completed' || m.status === 'forfeit');

  const handleCopy = async (link: ShareLink) => {
    if ((await copyTextToClipboard(link.url)) === 'copied') {
      setCopied(link.key);
      addToast({ type: 'success', message: 'Link copied!' });
      setTimeout(() => setCopied(null), 2000);
    } else {
      addToast({ type: 'error', message: 'Failed to copy' });
    }
  };

  const handleNativeShare = async () => {
    const result = await shareOrCopyLink({
      title: tournament.name,
      text: `Follow ${tournament.name} live!`,
      url: publicLinks.follow,
    });
    if (result === 'copied') addToast({ type: 'success', message: 'Link copied!' });
    else if (result === 'failed') addToast({ type: 'error', message: 'Failed to share' });
  };

  const activeMatches = () => scope.flatMap((member) => getActiveTournamentMatches(member, getGroupsByTournament(member.id), getMatchesByTournament(member.id)));

  const handleExportCSV = () => {
    const completed = activeMatches().filter((m) => m.status === 'completed' || m.status === 'forfeit');
    const rows = completed.map((m) => ({
      pair1Name: getPair(m.pair1Id)?.teamName || '?',
      pair2Name: getPair(m.pair2Id)?.teamName || '?',
      winnerName: m.score.winnerId ? (getPair(m.score.winnerId)?.teamName || '?') : 'Draw',
      stage: stageLabelFor(m),
      scoreLine: formatMatchScoreLine(m.score.sets),
    }));
    exportResultsCSV(rows, `${tournament.name.replace(/\s+/g, '-')}-results.csv`);
    addToast({ type: 'success', message: 'Match results exported to CSV' });
  };

  const handleExportSchedule = () => {
    const rows = activeMatches()
      .filter((m) => m.status === 'scheduled' || m.status === 'in_progress')
      .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))
      .map((m) => ({
        scheduledTime: formatMatchSchedule(m.scheduledTime),
        courtName: m.courtId ? courts.find((c) => c.id === m.courtId)?.name || '' : '',
        pair1Name: getPair(m.pair1Id)?.teamName || '?',
        pair2Name: getPair(m.pair2Id)?.teamName || '?',
        stage: stageLabelFor(m),
        status: formatMatchStatus(m.status),
      }));
    exportScheduleCSV(rows, `${tournament.name.replace(/\s+/g, '-')}-schedule.csv`);
    addToast({ type: 'success', message: 'Match schedule exported to CSV' });
  };

  const posterBody = (
    <div className="text-center">
      <img
        src={posterQr}
        alt="Large QR code"
        className="mx-auto h-56 w-56 rounded-lg border-2 border-slate-200 sm:h-64 sm:w-64"
      />
      <p className="type-caption mx-auto mt-3 max-w-xs break-all">{publicLinks.follow}</p>
      <p className="type-body mt-3 text-slate-600">Print and pin this at the venue so spectators can follow along on their phones.</p>
    </div>
  );

  return (
    <PageContainer width="medium">
      <PageHeader
        title="Share"
        description={isCategoryChild
          ? `Public links open the whole event (${tournaments[publicRootId]?.name || 'parent event'}) with all categories.`
          : 'Links and QR codes for spectators and players, plus print and export.'}
        meta={
          <>
            <HeaderChip>{pairs.length} teams</HeaderChip>
            <HeaderChip>{completedMatches.length}/{allMatches.length} matches played</HeaderChip>
          </>
        }
        actions={<Button onClick={handleNativeShare}><Share2 size={16} aria-hidden="true" /> Share</Button>}
      />

      {/* Public links: anyone can open these, no login */}
      <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
        <LinkCard
          link={spectator}
          icon={<Smartphone size={18} />}
          qr={spectatorQr}
          copied={copied === spectator.key}
          onCopy={() => void handleCopy(spectator)}
          badge={<Badge variant="success">Public</Badge>}
        />
        <LinkCard
          link={registration}
          icon={<ClipboardCheck size={18} />}
          qr={registrationQr}
          copied={copied === registration.key}
          onCopy={() => void handleCopy(registration)}
          badge={<Badge variant="success">Public</Badge>}
        />
      </div>

      <AccordionSection
        id="share-more-links"
        title="More links"
        summary="Print bracket, organizer dashboard, statistics"
      >
        <div className="space-y-4 p-4 pt-0">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <h4 className="type-eyebrow">Public</h4>
              <Badge variant="success">No login</Badge>
            </div>
            <LinkRow link={printLink} copied={copied === printLink.key} onCopy={() => void handleCopy(printLink)} />
          </div>
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <div className="flex items-center gap-2">
              <h4 className="type-eyebrow text-amber-800">Organizers only</h4>
              <Badge variant="warning">Login required</Badge>
            </div>
            {organizerLinks.map((link) => (
              <LinkRow key={link.key} link={link} copied={copied === link.key} onCopy={() => void handleCopy(link)} />
            ))}
          </div>
        </div>
      </AccordionSection>

      <SectionCard id="share-print-export" title="Print & export" description="Paper copies and spreadsheets for the desk.">
        <ActionRow columns={2}>
          <LinkButton href={printLink.url} target="_blank" variant="secondary" size="lg">
            <Printer size={16} aria-hidden="true" /> Print bracket
          </LinkButton>
          <Button variant="secondary" size="lg" onClick={handleExportSchedule}>
            <CalendarClock size={16} aria-hidden="true" /> Export schedule
          </Button>
          <Button variant="secondary" size="lg" onClick={handleExportCSV}>
            <Download size={16} aria-hidden="true" /> Export results CSV
          </Button>
          {!inlinePoster && (
            <Button variant="secondary" size="lg" onClick={() => setPosterOpen(true)}>
              <QrCode size={16} aria-hidden="true" /> Poster QR
            </Button>
          )}
        </ActionRow>
      </SectionCard>

      {inlinePoster && (
        <SectionCard id="share-poster" title="Poster QR" description="Full-size spectator QR code for printing.">
          {posterBody}
        </SectionCard>
      )}

      <Modal isOpen={posterOpen && !inlinePoster} onClose={() => setPosterOpen(false)} title="Poster QR" size="sm">
        {posterBody}
      </Modal>
    </PageContainer>
  );
}

function LinkRow({ link, copied, onCopy }: { link: ShareLink; copied: boolean; onCopy: () => void }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <div>
        <p className="type-body font-semibold text-slate-900">{link.label}</p>
        <p className="type-caption">{link.desc}</p>
      </div>
      <CopyOpenButtons link={link} copied={copied} onCopy={onCopy} size="md" />
    </div>
  );
}
