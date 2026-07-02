import './globals.css';
import Navbar from '../components/Navbar';

export const metadata = {
  title: 'in3D - 3D Model Community & Marketplace',
  description: 'Discover and share 3D printable models. Browse thousands of free STL files for your 3D printer.',
  keywords: '3D models, STL files, 3D printing, Bambu Lab, maker community',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <Navbar />
        <main>{children}</main>
      </body>
    </html>
  );
}
