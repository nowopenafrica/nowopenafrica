import { useEffect } from 'react';
import { useParams } from 'react-router-dom';

import BuilderWorkspace from '../components/admin/builder/BuilderWorkspace';
import { applySeo } from '../lib/seo';

/** /admin/builder/:businessId, the AI Business Builder for an unclaimed listing. */
export default function AdminBusinessBuilder() {
  const { businessId = '' } = useParams();
  useEffect(() => applySeo({
    title: 'AI Business Builder — Admin', description: 'Draft a business page from its own materials.', path: `/admin/builder/${businessId}`, robots: 'noindex, nofollow',
  }), [businessId]);
  return <BuilderWorkspace key={businessId} businessId={businessId} />;
}
