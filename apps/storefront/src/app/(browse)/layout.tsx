import type { ReactNode } from 'react';
import { Header, Footer } from '../../components/primitives';
import { navigation } from '../../browse/navigation';
import '../../components/atelier.css';
import '../../home/home.css';
import '../../browse/browse.css';
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="atelier-ui home browse" id="top">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Header links={navigation} bag />
      <main id="main">{children}</main>
      <Footer />
    </div>
  );
}
