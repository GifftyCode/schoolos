import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  [
    "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap",
    "rounded-control font-medium",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-premium",
    "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-fg shadow-soft hover:bg-primary-hover",
        secondary: "border border-line-strong bg-surface text-fg hover:bg-sunken",
        outline: "border border-line-strong bg-surface text-fg hover:bg-sunken",
        ghost: "text-fg hover:bg-sunken",
        accent:
          "border border-accent/40 bg-accent-soft text-accent-strong hover:border-accent hover:bg-accent-soft/70",
        danger: "bg-danger text-white shadow-soft hover:brightness-110",
        link: "h-auto px-0 text-accent-strong underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);
