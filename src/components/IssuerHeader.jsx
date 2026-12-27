// The coloured header of an on-screen invoice (client page and the app's own view).
export default function IssuerHeader({ brand, who, heading, number }) {
  const soft = { fontSize: 11, opacity: .75, overflowWrap: 'anywhere' }
  return (
    <div style={{ background: brand.navy, borderBottom: `4px solid ${brand.accent}`, padding: '20px 18px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 220px' }}>
        {brand.logo && <img src={brand.logo} alt="" style={{ height: 44, width: 44, flexShrink: 0, background: 'white', borderRadius: 8, padding: 3, objectFit: 'contain' }} onError={e => e.target.style.display = 'none'} />}
        <div style={{ color: 'white', minWidth: 0 }}>
          {who.title.map(line => (
            <div key={line} style={{ fontFamily: "'Playfair Display', serif", fontSize: who.title.length > 1 ? 15 : 18, fontWeight: 700, overflowWrap: 'anywhere' }}>{line}</div>
          ))}
          {who.sub && <div style={{ fontSize: 13 }}>{who.sub}</div>}
          {who.forLine && <div style={{ fontSize: 15, fontWeight: 700, color: brand.accent, marginTop: 1, marginBottom: 3 }}>{who.forLine}</div>}
          {!who.legacy && who.tagline && <div style={soft}>{who.tagline}</div>}
          {!who.legacy && who.address && <div style={soft}>{who.address}</div>}
          <div style={soft}>{[who.email, who.phone].filter(Boolean).join(' · ')}</div>
          <div style={soft}>{who.website}</div>
          {who.ident && <div style={{ ...soft, opacity: 1, fontWeight: 700 }}>{who.ident}</div>}
        </div>
      </div>
      <div style={{ textAlign: 'right', color: 'white', marginLeft: 'auto' }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 1 }}>{heading}</div>
        <div style={{ fontFamily: 'monospace', fontSize: 12, opacity: .8 }}>{number}</div>
      </div>
    </div>
  )
}
