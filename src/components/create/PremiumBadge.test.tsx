import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { PreviewCard } from './TemplateGallery';
import { PremiumContext } from '../../lib/create/premiumLibrary';
import { DESIGN_TEMPLATES } from '../../lib/designTemplates';
import { DESIGN_STYLES } from '../../lib/design/styles';

const card = () => (
  <PreviewCard template={DESIGN_TEMPLATES[0]} styleKey={DESIGN_STYLES[0].key} brand="#2563eb" onOpen={() => {}} />
);

describe('a design card in the Premium library', () => {
  it('wears the Premium badge with the price read from the database', () => {
    render(
      <MemoryRouter>
        <PremiumContext.Provider value={{ short: '25 NOC', long: '25 NOC (₦1,250)', onSale: false }}>{card()}</PremiumContext.Provider>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('premium-badge')).toHaveTextContent('Premium · 25 NOC');
  });

  it('says Premium without a price when none could be read', () => {
    render(
      <MemoryRouter>
        <PremiumContext.Provider value={{ short: null, long: null, onSale: false }}>{card()}</PremiumContext.Provider>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('premium-badge').textContent?.trim()).toBe('Premium');
  });

  it('wears no badge outside the Premium library', () => {
    render(<MemoryRouter>{card()}</MemoryRouter>);
    expect(screen.queryByTestId('premium-badge')).toBeNull();
  });
});
