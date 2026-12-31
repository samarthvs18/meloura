'use client';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
} from 'react';
import { CartContents } from '../commerce/cart';
import { useBagCount } from '../product/bag';
type Children = { children: ReactNode };
export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={'button ' + (props.className ?? '')}
    />
  );
}
export function IconButton({
  label,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <Button {...props} aria-label={label} className="icon-button" />;
}
export function Container({ children }: Children) {
  return <div className="container">{children}</div>;
}
export function Heading({ children }: Children) {
  return <h2 className="editorial">{children}</h2>;
}
export function Text({ children }: Children) {
  return <p className="body-copy">{children}</p>;
}
export function Section({
  id,
  title,
  children,
}: { id: string; title: string } & Children) {
  return (
    <section id={id} aria-label={title} className="section">
      <Heading>{title}</Heading>
      {children}
    </section>
  );
}
export function BrandLogo({ src }: { src?: string }) {
  return (
    <a className="brand" href="/">
      {src ? <img src={src} alt="MÉLOURA" /> : 'MÉLOURA'}
    </a>
  );
}
export function Header({
  links,
  bag,
}: {
  links: Array<[string, string]>;
  bag?: boolean;
}) {
  const count = useBagCount();
  const [drawer, setDrawer] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <header className="mast">
      <Container>
        <div className="nav-row">
          <BrandLogo />
          <button
            className="menu"
            aria-expanded={open}
            aria-controls="nav"
            onClick={() => setOpen(!open)}
          >
            Menu
          </button>
          <nav id="nav" aria-label="Main" data-open={open}>
            {links.map(([name, url]) => (
              <a onClick={() => setOpen(false)} key={url} href={url}>
                {name}
              </a>
            ))}
          </nav>
          {bag && (
            <button
              onClick={() => setDrawer(true)}
              className="bag"
              aria-label={`Shopping bag, ${count} packs`}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="21"
                viewBox="0 0 18 21"
                fill="none"
                stroke="currentColor"
              >
                <path d="M2 7h14l1 12H1zM6 8V5a3 3 0 0 1 6 0v3" />
              </svg>{' '}
              Bag ({count})
            </button>
          )}
        </div>
      </Container>
      {bag && (
        <Overlay
          open={drawer}
          drawer
          title="Shopping bag"
          onClose={() => setDrawer(false)}
        >
          {drawer && <CartContents drawer onClose={() => setDrawer(false)} />}
        </Overlay>
      )}
    </header>
  );
}
export function Footer() {
  return (
    <footer>
      <Container>
        <BrandLogo />
        <p>Somewhere between craving and poetry.</p>
      </Container>
    </footer>
  );
}
export function Breadcrumbs({
  items,
}: {
  items: { name: string; href?: string }[];
}) {
  return (
    <nav aria-label="Breadcrumb" className="crumb">
      {items.map((item, i) => (
        <span key={item.name}>
          {i > 0 ? ' / ' : ''}
          {item.href ? (
            <a href={item.href}>{item.name}</a>
          ) : (
            <span aria-current="page">{item.name}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      {label}
      <input {...props} />
    </label>
  );
}
export function Overlay({
  title,
  open,
  onClose,
  drawer = false,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  drawer?: boolean;
} & Children) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={drawer ? 'drawer' : ''}
      onClose={onClose}
    >
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <IconButton label="Close" onClick={onClose}>
          ×
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
export function Toast({ message }: { message: string }) {
  return (
    <div role="status" className="toast">
      {message}
    </div>
  );
}
export function Skeleton() {
  return (
    <div className="skeleton" role="status" aria-label="Loading preview" />
  );
}
export function EmptyState({ message }: { message: string }) {
  return <p className="notice">{message}</p>;
}
export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="notice" role="alert">
      {message} <button onClick={retry}>Retry</button>
    </div>
  );
}
