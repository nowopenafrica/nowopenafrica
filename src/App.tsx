import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Navbar from './components/layout/Navigation';
import Footer from './components/layout/Footer';
import Home from './pages/Home';
import Businesses from './pages/Businesses';
import BusinessDetail from './pages/BusinessDetail';
import Adverts from './pages/Adverts';
import AdvertDetail from './pages/AdvertDetail';
import Media from './pages/Media';
import MediaDetail from './pages/MediaDetail';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import Dashboard from './pages/Dashboard';
import AdminDashboard from './pages/AdminDashboard';
import DigitalForms from './pages/DigitalForms';
import Pricing from './pages/Pricing';
import Waitlist from './pages/Waitlist';
import ProtectedRoute from './components/ProtectedRoute';
import ChatBot from './components/ChatBot';

// Loaded on demand: it carries the whole Motion Graphics Bible.
const MotionBible = lazy(() => import('./pages/MotionBible'));
const MotionStudio = lazy(() => import('./pages/MotionStudio'));
const PrintStudio = lazy(() => import('./pages/PrintStudio'));
import './index.css';

function App() {
  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Navbar />
      <main className="flex-grow">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/businesses" element={<Businesses />} />
          <Route path="/businesses/:id" element={<BusinessDetail />} />
          {/* Friendly profile URLs at the root, e.g. /kalahari-films.
              Static routes above always win over this dynamic segment.
              /business/:username is kept for backwards compatibility. */}
          <Route path="/business/:username" element={<BusinessDetail />} />
          <Route path="/:username" element={<BusinessDetail />} />
          <Route path="/adverts" element={<Adverts />} />
          <Route path="/adverts/:id" element={<AdvertDetail />} />
          <Route path="/media" element={<Media />} />
          <Route path="/media/:id" element={<MediaDetail />} />
          <Route path="/motion" element={
            <Suspense fallback={<p className="p-8 text-center text-gray-600">Loading…</p>}>
              <MotionBible />
            </Suspense>
          } />
          <Route path="/motion/templates" element={
            <Suspense fallback={<p className="p-8 text-center text-gray-600">Loading…</p>}>
              <MotionStudio />
            </Suspense>
          } />
          <Route path="/motion/templates/:id" element={
            <Suspense fallback={<p className="p-8 text-center text-gray-600">Loading…</p>}>
              <MotionStudio />
            </Suspense>
          } />
          <Route path="/print" element={
            <Suspense fallback={<p className="p-8 text-center text-gray-600">Loading…</p>}>
              <PrintStudio />
            </Suspense>
          } />
          <Route path="/print/:id" element={
            <Suspense fallback={<p className="p-8 text-center text-gray-600">Loading…</p>}>
              <PrintStudio />
            </Suspense>
          } />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/digital-forms" element={<DigitalForms />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/waitlist" element={<Waitlist />} />
          <Route path="/profile" element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          } />
          <Route path="/dashboard" element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          } />
          {/* AdminDashboard does its own gating (role check + access-denied
              screen), which also enables the dev-only ?preview mode */}
          <Route path="/admin" element={<AdminDashboard />} />
        </Routes>
      </main>
      <Footer />
      <ChatBot />
      <Toaster position="top-right" />
    </div>
  );
}

export default App;
