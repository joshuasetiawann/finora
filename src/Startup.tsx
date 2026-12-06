export function Startup({ slow, onRetry }: { slow: boolean; onRetry?: () => void }) {
  return <main className="startup">
    <div className="startup-header">
      <div className="startup-brand"><img src="/favicon.svg" width="40" height="40" alt="" /><span>finora<span>.</span></span></div>
      <div className="startup-status" role={onRetry ? 'alert' : 'status'}>
        <h1>{onRetry ? 'Finora belum bisa dibuka' : 'Menyiapkan Finora'}</h1>
        <p>{onRetry ? 'Periksa koneksi internet, lalu coba lagi.' : slow ? 'Koneksi berjalan lambat. Masih memuat…' : 'Memeriksa sesi dan menyiapkan ruang keuangan Anda.'}</p>
      </div>
      {onRetry && <button className="button primary" onClick={onRetry}>Coba lagi</button>}
    </div>
    {!onRetry && <div className="startup-preview" aria-hidden="true">
      <div className="startup-balance"><i /><i /></div>
      <div className="startup-stats"><div><i /><i /></div><div><i /><i /></div><div><i /><i /></div></div>
      <div className="startup-list"><i /><i /><i /></div>
    </div>}
  </main>
}
