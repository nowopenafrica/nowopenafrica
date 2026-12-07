import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createRequire } from 'node:module';

import { Button, ButtonLink, buttonClasses, Card, Input } from './index';

describe('Button', () => {
  it('is a real button that defaults to type="button" (no accidental form submits)', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
  });

  it('meets the 44px touch minimum in px at the default size, whatever the root font size', () => {
    expect(buttonClasses()).toContain('min-h-[44px]');
    expect(buttonClasses({ size: 'lg' })).toContain('min-h-[48px]');
  });

  it('blocks a second click and says it is busy while loading', () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Send</Button>);
    const btn = screen.getByRole('button', { name: 'Send' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('has a visible keyboard focus ring on every variant', () => {
    for (const v of ['primary', 'secondary', 'ghost', 'danger', 'inverse'] as const) {
      expect(buttonClasses({ variant: v })).toContain('focus-visible:ring-2');
    }
  });

  it('renders ButtonLink as a link, not a button', () => {
    render(<MemoryRouter><ButtonLink to="/discover">Browse</ButtonLink></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Browse' })).toHaveAttribute('href', '/discover');
  });
});

describe('Card', () => {
  it('only animates when the visitor has not asked for reduced motion', () => {
    const { container } = render(<Card interactive>x</Card>);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain('motion-safe:hover:-translate-y-0.5');
    expect(cls).not.toMatch(/(^|\s)hover:-translate-y/);
  });
});

describe('Input', () => {
  it('is labelled even when the label is visually hidden', () => {
    render(<Input label="Business name" hideLabel />);
    expect(screen.getByLabelText('Business name')).toBeInTheDocument();
  });

  it('ties the hint to the field', () => {
    render(<Input label="Phone" hint="We never show this publicly." />);
    const field = screen.getByLabelText('Phone');
    const hint = screen.getByText('We never show this publicly.');
    expect(field.getAttribute('aria-describedby')).toContain(hint.id);
  });

  it('announces an error and marks the field invalid', () => {
    render(<Input label="Email" error="Enter a valid email address." />);
    const field = screen.getByLabelText('Email');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(field.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
  });
});

describe('tokens', () => {
  const require = createRequire(import.meta.url);
  const config = require('../../../tailwind.config.js');
  const extend = (config.default ?? config).theme.extend;

  it('keeps `brand` identical to the `nowopen` ramp, so the two names never drift', () => {
    expect(extend.colors.brand).toEqual(extend.colors.nowopen);
  });

  it('names radius and shadow by role', () => {
    expect(Object.keys(extend.borderRadius)).toEqual(['control', 'card', 'panel']);
    expect(Object.keys(extend.boxShadow)).toEqual(['card', 'raised', 'overlay']);
  });

  it('sets body text in Outfit and keeps Coolvetica for display', () => {
    expect(extend.fontFamily.sans[0]).toBe('Outfit');
    expect(extend.fontFamily.display[0]).toBe('Coolvetica');
  });
});
