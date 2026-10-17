import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { AppBackground } from './AppBackground';
import { ToastContainer } from './common/Toast';
import { Button } from './common/Button';
import { PageContainer, type PageWidth } from './layout/PageContainer';

/**
 * Shared frame for the standalone account pages (Profile, Tournament history, User management):
 * background, safe-area top, the page gutter (16 / 24 / 32px) and width cap from `PageContainer`, and a
 * 44px "Back to Home" link.
 */
export function AccountPageFrame({ width, backLabel = 'Back to Home', children }: { width: PageWidth; backLabel?: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen relative safe-area-pt">
      <AppBackground />
      <PageContainer width={width} gutter>
        <Button variant="ghost" onClick={() => navigate('/')} className="-ml-3 !justify-start">
          <ChevronLeft size={16} aria-hidden="true" /> {backLabel}
        </Button>
        {children}
      </PageContainer>
      <ToastContainer />
    </div>
  );
}
