
import React, { useState, useEffect } from 'react';
import { telemetryService } from '../../services/telemetryService';
import { useSequencerStore } from '../../stores/useSequencerStore';

export const GlobalErrorListener: React.FC = () => {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lang = useSequencerStore((s) => s.lang);
  const isPt = lang === 'pt';

  useEffect(() => {
    const sendTelemetry = (type: string, message: string, stack?: string) => {
      try {
        const errorObj = new Error(message);
        if (stack) errorObj.stack = stack;
        telemetryService.logError(errorObj, type);
      } catch (_) {}
    };

    const handleError = (e: ErrorEvent) => {
      console.warn('[Ignored Runtime Error]:', e.message, e.error);
      sendTelemetry('GlobalError', e.message, e.error?.stack);
    };

    const handleRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason;
      const stack = reason?.stack || reason?.message || String(reason);
      console.warn('[Ignored Promise Rejection]:', stack);
      sendTelemetry('UnhandledRejection', String(reason?.message || reason), stack);
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  if (!errorMsg) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: '#8b2a1a',
      color: '#f4ecd8',
      padding: '2rem',
      zIndex: 999999,
      fontFamily: 'monospace',
      overflowY: 'auto',
      fontSize: '13px',
      textAlign: 'left',
      border: '10px double #f4ecd8',
      boxSizing: 'border-box'
    }}>
      <h1 style={{ fontSize: '20px', borderBottom: '2px solid #f4ecd8', paddingBottom: '0.5rem', marginBottom: '1rem', fontFamily: 'sans-serif' }}>
        {isPt ? 'ERRO ASSÍNCRONO DETECTADO' : 'ERREUR ASYNCHRONE DÉTECTÉE'}
      </h1>
      <p>
        {isPt
          ? 'O aplicativo detectou um erro fora do ciclo padrão de renderização:'
          : "L'application a détecté une erreur hors du cycle de rendu standard :"}
      </p>
      <pre style={{ backgroundColor: 'rgba(0,0,0,0.3)', padding: '1rem', overflowX: 'auto', whiteSpace: 'pre-wrap', border: '1px solid rgba(255,255,255,0.2)' }}>
        {errorMsg}
      </pre>
      <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
        <button
          type="button"
          onClick={() => setErrorMsg(null)}
          style={{
            padding: '0.5rem 1.2rem',
            backgroundColor: '#f4ecd8',
            color: '#8b2a1a',
            border: 'none',
            fontWeight: 'bold',
            cursor: 'pointer',
            boxShadow: '3px 3px 0 #000'
          }}
        >
          {isPt ? 'Fechar / Ignorar' : 'Fermer / Ignorer'}
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '0.5rem 1.2rem',
            backgroundColor: 'transparent',
            color: '#f4ecd8',
            border: '2px solid #f4ecd8',
            fontWeight: 'bold',
            cursor: 'pointer'
          }}
        >
          {isPt ? 'Recarregar' : 'Recharger'}
        </button>
      </div>
    </div>
  );
};
