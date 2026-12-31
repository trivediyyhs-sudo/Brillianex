/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import AtmsRoundabout3D from './components/AtmsRoundabout3D';
import CityEcosystem3D from './components/CityEcosystem3D';
import RecyclingPlant3D from './components/RecyclingPlant3D';
import TaxMapDashboard from './taxmap/TaxMapDashboard';
import SocialCalendarStudio from './social/SocialCalendarStudio';

export default function App() {
  const sceneParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('scene')
      : null;
  const isCity3D = sceneParam === 'city3d';
  const isPlant3D = sceneParam === 'plant3d';
  const isAtms3D = sceneParam === 'atms3d';
  const isTaxMap = sceneParam === 'taxmap';
  const isSocial = sceneParam === 'social';

  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const initialHash = useRef<string>(
    typeof window !== 'undefined' && window.location.hash ? window.location.hash : '#home'
  );

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    if (isCity3D || isPlant3D || isAtms3D || isTaxMap || isSocial) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (
        event.data &&
        event.data.type === 'brillianex-hash' &&
        typeof event.data.hash === 'string' &&
        window.location.hash !== event.data.hash
      ) {
        window.history.replaceState(null, '', event.data.hash);
      }
    };

    const onHashChange = () => {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'set-hash', hash: window.location.hash || '#home' },
        window.location.origin
      );
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [isCity3D, isPlant3D, isAtms3D, isTaxMap, isSocial]);

  const quotaBanner = quotaExceeded ? (
    <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-amber-950 underline hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (isTaxMap) {
    return (
      <div className="flex h-screen w-full flex-col overflow-hidden bg-[#0A101D]">
        {quotaBanner}
        <div className="min-h-0 flex-1">
          <TaxMapDashboard />
        </div>
      </div>
    );
  }

  if (isCity3D) {
    return (
      <div className="h-screen w-full overflow-hidden bg-[#d8c9b0]">
        <CityEcosystem3D />
      </div>
    );
  }

  if (isPlant3D) {
    return (
      <div className="h-screen w-full overflow-hidden bg-[#d8c9b0]">
        <RecyclingPlant3D />
      </div>
    );
  }

  if (isAtms3D) {
    return (
      <div className="h-screen w-full overflow-hidden bg-[#0b1528]">
        <AtmsRoundabout3D />
      </div>
    );
  }

  if (isSocial) {
    return <SocialCalendarStudio />;
  }

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#0A101D]">
      {quotaBanner}
      <iframe
        ref={iframeRef}
        src={`/brillianex.html${initialHash.current}`}
        title="Brillianex Solutions Private Limited"
        className="block min-h-0 w-full flex-1 border-0 bg-[#0A101D]"
      />
    </div>
  );
}
