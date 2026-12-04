import { useId } from 'react';
import { Icon } from '../../../shared/ui/Icon';
import { navigationGroups, type Screen } from '../i18n/pt-PT';

export function WorkspaceNavigation({
  screen,
  openReminders,
  onNavigate,
  label = 'Navegação principal',
}: {
  screen: Screen;
  openReminders: number;
  onNavigate: (screen: Screen) => void;
  label?: string;
}) {
  const baseId = useId();
  return (
    <nav className="workspace-nav" aria-label={label}>
      {navigationGroups.map((group) => {
        const headingId = `${baseId}-${group.id}`;
        return (
          <div key={group.id} className="nav-group" role="group" aria-labelledby={headingId}>
            <span id={headingId} className="nav-group-label">
              {group.label}
            </span>
            <div className="nav-group-items">
              {group.items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  aria-label={
                    n.id === 'recurring' && openReminders > 0
                      ? `${n.label}, ${openReminders} ${openReminders === 1 ? 'lembrete por rever' : 'lembretes por rever'}`
                      : undefined
                  }
                  className={screen === n.id ? 'nav-item active' : 'nav-item'}
                  onClick={() => onNavigate(n.id)}
                  aria-current={screen === n.id ? 'page' : undefined}
                >
                  <Icon name={n.icon} />
                  <span className="nav-item-label">{n.label}</span>
                  {n.id === 'recurring' && openReminders > 0 && (
                    <em className="nav-badge" aria-hidden="true">
                      {openReminders}
                    </em>
                  )}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
