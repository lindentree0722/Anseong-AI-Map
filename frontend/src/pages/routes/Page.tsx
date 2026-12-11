import RoutePlanner from './RoutePlanner'
import '../traffic/traffic.css'

export default function RoutesPage() {
  return <div className="page-traffic">
    <div className="app-shell">
      <main className="main-content">
        <header className="topbar"><h1>멈춤 없는 길</h1></header>
        <RoutePlanner />
      </main>
    </div>
  </div>
}
