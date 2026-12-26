import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-[#262C36] bg-[#191D24] ${className}`}>
      {children}
    </div>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none cursor-pointer';
  const variants = {
    primary: 'bg-[#39D98A] text-[#0B1210] hover:bg-[#49E397] shadow-sm shadow-[#39D98A]/20',
    secondary: 'bg-[#252B34] text-[#F5F7FA] hover:bg-[#2F3743] border border-[#2E3642]',
    ghost: 'bg-transparent text-[#929AA6] hover:text-[#F5F7FA] hover:bg-[#252B34]/70',
    danger: 'bg-[#FF5C6C]/15 text-[#FF7B88] border border-[#FF5C6C]/30 hover:bg-[#FF5C6C]/25',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs min-h-[34px]',
    md: 'px-4 py-2.5 text-sm min-h-[42px]',
    lg: 'px-5 py-3 text-sm font-semibold min-h-[48px]',
  };
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Badge({
  children,
  color = '#39D98A',
  className = '',
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${className}`}
      style={{ backgroundColor: `${color}22`, color }}
    >
      {children}
    </span>
  );
}

export function StatTile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-[#262C36] bg-[#191D24] p-3">
      <div className="text-[11px] font-medium text-[#929AA6]">{label}</div>
      <div
        className="mt-1 font-mono text-xl font-semibold tracking-tight tabular-nums"
        style={accent ? { color: accent } : undefined}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-[#929AA6]">{sub}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#2E3642] bg-[#191D24]/60 px-6 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#252B34] text-[#39D98A]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#F5F7FA]">{title}</h3>
      <p className="mt-1 max-w-xs text-xs text-[#929AA6]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
