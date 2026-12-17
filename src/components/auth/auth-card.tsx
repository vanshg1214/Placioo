interface AuthCardProps {
  /** Small label above the title, e.g. "Welcome back". */
  eyebrow?: string;
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthCard({ eyebrow, title, description, children, footer }: AuthCardProps) {
  return (
    <div className="w-full max-w-[27rem]">
      {eyebrow && <p className="mb-3 text-sm font-medium text-muted-foreground">{eyebrow}</p>}
      <h1 className="text-[2rem] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground sm:text-[2.25rem]">
        {title}
      </h1>
      <p className="mt-3.5 text-base leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-9">{children}</div>
      {footer && <div className="mt-8 text-center text-[0.9375rem] text-muted-foreground">{footer}</div>}
    </div>
  );
}
