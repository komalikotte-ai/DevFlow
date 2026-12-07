import { render, screen } from '@testing-library/react';
import { StatusBadge, PriorityBadge, ProgressBar, ErrorBox, timeAgo } from './ui';

describe('ui components', () => {
  it('renders a readable status label', () => {
    render(<StatusBadge status="IN_PROGRESS" />);
    expect(screen.getByText('IN PROGRESS')).toBeInTheDocument();
  });
  it('renders priority', () => {
    render(<PriorityBadge priority="CRITICAL" />);
    expect(screen.getByText('CRITICAL')).toBeInTheDocument();
  });
  it('computes progress width', () => {
    const { container } = render(<ProgressBar value={1} max={4} />);
    expect((container.querySelector('div > div') as HTMLElement).style.width).toBe('25%');
  });
  it('shows errors with an alert role and hides when empty', () => {
    const { rerender } = render(<ErrorBox message="Boom" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
    rerender(<ErrorBox message="" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('formats relative time', () => {
    expect(timeAgo(new Date().toISOString())).toBe('just now');
    expect(timeAgo(new Date(Date.now() - 2 * 3600e3).toISOString())).toBe('2h ago');
  });
});
