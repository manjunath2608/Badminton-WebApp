import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { generateQRCodeDataURL } from '../utils/qrCode';
import { buildPublicLinks, copyTextToClipboard, getPublicRootTournamentId, getAppBaseUrl, shareOrCopyLink } from '../utils/shareLinks';
import { useMemo, useState } from 'react';
import { formatTournamentStatus, formatDate } from '../utils/formatters';
import { useToastStore } from '../stores/toastStore';
import { Share2, ShieldAlert } from 'lucide-react';
import { usePermissions } from '../hooks/usePermissions';

export function SharePage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournament = useTournamentStore((s) => (tid ? s.tournaments[tid] : undefined));
  const { getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament } = usePairStore();
  const addToast = useToastStore((s) => s.addToast);
  const { canShareTournament } = usePermissions();
  const [copied, setCopied] = useState<string | null>(null);

  const tournaments = useTournamentStore((s) => s.tournaments);
  const baseUrl = getAppBaseUrl();
  // Public links address the parent event for category child tournaments (the public snapshot is published per parent event).
  const publicRootId = tid ? getPublicRootTournamentId(tournaments, tid) : '';
  const publicLinks = buildPublicLinks(publicRootId, baseUrl);
  const isCategoryChild = !!tid && publicRootId !== tid;

  const links = useMemo(() => {
    if (!tid) return [];
    return [
      {
        label: 'Participant Live View',
        desc: 'Public no-login view with teams, groups, schedule, standings, and scores',
        url: publicLinks.follow,
        icon: '📱',
      },
      {
        label: 'Registration & Check-In',
        desc: 'Public no-login portal for captains to request entry or arrival confirmation',
        url: publicLinks.join,
        icon: '✅',
      },
      {
        label: 'Print Bracket',
        desc: 'Public print-ready bracket, schedule, and standings',
        url: publicLinks.print,
        icon: '🖨️',
      },
      {
        label: 'Organizer Dashboard',
        desc: 'Management controls and operational tools, login required',
        url: `${baseUrl}#/tournament/${tid}/dashboard`,
        icon: '🛠️',
      },
      {
        label: 'Statistics',
        desc: 'Team stats and match history, login required',
        url: `${baseUrl}#/tournament/${tid}/stats`,
        icon: '📈',
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tid, baseUrl, publicRootId]);

  if (!tid || !tournament) return null;

  if (!canShareTournament) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Restricted"
          title="Share Tournament"
          description="Only owners, admins, and editors can create organizer share links and QR codes."
          icon={Share2}
        />
        <Card className="text-center py-12">
          <ShieldAlert size={42} className="mx-auto mb-4 text-slate-300 dark:text-slate-600" />
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">Sharing is unavailable for this role</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">You can still view tournament pages your role is allowed to access.</p>
        </Card>
      </div>
    );
  }

  const allMatches = getMatchesByTournament(tid);
  const pairs = getPairsByTournament(tid);
  const completedMatches = allMatches.filter((m) => m.status === 'completed' || m.status === 'forfeit');

  const handleCopy = async (url: string, label: string) => {
    if ((await copyTextToClipboard(url)) === 'copied') {
      setCopied(label);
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Distribution"
        title="Share Tournament"
        description="Create spectator-first links and QR codes, with organizer tools clearly marked."
        icon={Share2}
        meta={
          <>
            <HeaderChip>{pairs.length} teams</HeaderChip>
            <HeaderChip>{completedMatches.length}/{allMatches.length} matches played</HeaderChip>
          </>
        }
        actions={<Button className="w-full sm:w-auto" onClick={handleNativeShare}><Share2 size={16} /> Share Tournament</Button>}
      />

      {/* Tournament Info */}
      <Card>
        <div className="text-center mb-4">
          <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">{tournament.name}</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tournament.venue} &middot; {formatDate(tournament.date)} &middot;{' '}
            {formatTournamentStatus(tournament.status)}
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {pairs.length} teams &middot; {completedMatches.length}/{allMatches.length} matches played
          </p>
          {isCategoryChild && (
            <p className="mt-2 text-xs text-primary-700 dark:text-primary-300">
              Public links open the whole event ({tournaments[publicRootId]?.name || 'parent event'}) with all categories.
            </p>
          )}
        </div>
      </Card>

      {/* Shareable Links */}
      <div className="grid gap-4 sm:grid-cols-2">
        {links.map((link) => {
          const qr = generateQRCodeDataURL(link.url, 3);
          return (
            <Card key={link.label}>
              <div className="flex items-start gap-4">
                <img src={qr} alt={`QR for ${link.label}`} className="w-20 h-20 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700" />
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    {link.icon} {link.label}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{link.desc}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      size="md"
                      variant={copied === link.label ? 'success' : 'secondary'}
                      onClick={() => handleCopy(link.url, link.label)}
                    >
                      {copied === link.label ? 'Copied!' : 'Copy Link'}
                    </Button>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-11 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600 transition-colors inline-flex items-center"
                    >
                      Open
                    </a>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Full-size QR for printing */}
      <Card>
        <div className="text-center">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Full-Size QR Code for Printing
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Print and pin this at the venue so spectators can follow along on their phones
          </p>
          <img
            src={generateQRCodeDataURL(publicLinks.follow, 8)}
            alt="Large QR code"
            className="w-56 h-56 mx-auto rounded-lg border-2 border-slate-200 dark:border-slate-700"
          />
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-3 max-w-xs mx-auto break-all">
            {publicLinks.follow}
          </p>
        </div>
      </Card>
    </div>
  );
}
