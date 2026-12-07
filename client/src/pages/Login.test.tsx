import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import Login from './Login';
import { AuthProvider } from '../context/AuthContext';

vi.mock('../api/client', () => ({
  TOKEN_KEY: 'devflow_token',
  api: { post: vi.fn().mockRejectedValue({ isAxiosError: true, response: { data: { error: 'Invalid email or password' } }, message: 'x' }), get: vi.fn() },
  errorMessage: () => 'Invalid email or password',
}));

const setup = () => render(<MemoryRouter><AuthProvider><Login /></AuthProvider></MemoryRouter>);

describe('Login page', () => {
  it('renders the sign-in form', () => {
    setup();
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create an account/i })).toHaveAttribute('href', '/register');
  });
  it('shows an error when sign-in fails', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrongpass');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});
