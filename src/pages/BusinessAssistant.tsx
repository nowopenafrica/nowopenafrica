import { useEffect } from 'react';
import { useParams } from 'react-router-dom';

import BuilderWorkspace from '../components/admin/builder/BuilderWorkspace';
import { applySeo } from '../lib/seo';

/** /dashboard/assistant/:businessId, the owner's AI assistant for their own page. */
export default function BusinessAssistant() {
  const { businessId = '' } = useParams();
  useEffect(() => applySeo({
    title: 'AI assistant — NowOpen Africa', description: 'Improve your business page from your own materials.', path: `/dashboard/assistant/${businessId}`, robots: 'noindex, nofollow',
  }), [businessId]);
  return <BuilderWorkspace key={businessId} businessId={businessId} owner />;
}
