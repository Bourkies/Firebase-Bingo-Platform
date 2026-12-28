import React from 'react';

export type StatusBannerTone = 'info' | 'warning' | 'success' | 'danger' | 'neutral';

export interface StatusBannerProps {
  tone: StatusBannerTone;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  role?: React.AriaRole;
}

/**
 * Semantic theme-safe alert banner wired strictly to CSS status tokens so
 * Dark, Light, and Australian themes all maintain high contrast automatically.
 */
export const StatusBanner: React.FC<StatusBannerProps> = ({
  tone,
  icon,
  action,
  children,
  className,
  style,
  role,
}) => {
  const classes = ['status-banner', `status-banner--${tone}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style} role={role}>
      {icon && <span className="status-banner-icon" aria-hidden="true">{icon}</span>}
      <div className="status-banner-body">{children}</div>
      {action && <div className="status-banner-action">{action}</div>}
    </div>
  );
};
