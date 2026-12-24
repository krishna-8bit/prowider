import { Link, NavLink, Outlet } from 'react-router-dom';

export default function SiteLayout() {
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/request-service" className="brand"><span className="brand-mark">P</span><span>prowider</span></Link>
        <nav className="nav-links">
          <NavLink to="/request-service">Request a service</NavLink>
          <NavLink to="/dashboard">Provider dashboard</NavLink>
          <NavLink to="/test-tools">Test tools</NavLink>
        </nav>
      </header>
      <main className="page-container"><Outlet /></main>
      <footer className="footer">Prowider · Lead generation and automatic distribution demo</footer>
    </div>
  );
}
