import { Link } from "react-router";
import { useAuth } from "../auth";

export function Header() {
  const { user, logout } = useAuth();
  return (
    <header className="header">
      <Link to="/" className="brand">
        <span className="logo" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        TaskFlow
      </Link>
      <div className="header-right">
        <span className="muted">{user?.name}</span>
        <button className="btn ghost" onClick={logout}>
          Log out
        </button>
      </div>
    </header>
  );
}
