import React from 'react';
import { Alert, Text } from 'react-native';
import { fireEventAsync, screen } from '@testing-library/react-native';
import { AccountRepository } from '../backend/client/AccountRepository';
import { SupabaseAuthRepository } from '../backend/client/auth';
import { AuthScreen } from '../src/screens/AuthScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { useApp } from '../src/storage/AppProvider';
import { renderWithProviders } from './renderWithProviders';

const account = {
  userId: 'test-user',
  email: 'user@example.test',
  name: 'Explorer',
};

function createAccountFixture() {
  const query = {
    select: jest.fn(() => query),
    eq: jest.fn(() => query),
    abortSignal: jest.fn(() => query),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  };
  const client = { from: jest.fn(() => query), rpc: jest.fn() };
  return { query, client, repository: new AccountRepository(client, account) };
}

afterEach(() => {
  jest.restoreAllMocks();
});

test('sign-in shows an invalid credential error and accepts a corrected password', async () => {
  const auth = {
    signInWithPassword: jest
      .fn()
      .mockResolvedValueOnce({ error: { code: 'invalid_credentials' } })
      .mockResolvedValueOnce({
        data: {
          session: {
            user: {
              id: account.userId,
              email: account.email,
              user_metadata: { display_name: account.name },
            },
            access_token: 'test-session-token',
          },
        },
      }),
  };
  const storage = {
    getItem: jest.fn().mockResolvedValue(null),
    removeItem: jest.fn().mockResolvedValue(undefined),
  };
  const repository = new SupabaseAuthRepository({ auth }, storage, {});
  const finishLogin = jest.fn();

  await renderWithProviders(
    <AuthScreen
      mode="login"
      cloudMode
      onSubmit={async ({ email, password }) =>
        finishLogin(await repository.signIn(email, password))
      }
    />,
  );
  await fireEventAsync.changeText(
    screen.getByLabelText('Email'),
    account.email,
  );
  await fireEventAsync.changeText(
    screen.getByLabelText('Password'),
    'invalid-password',
  );
  await fireEventAsync.press(screen.getByRole('button', { name: 'Sign In' }));
  expect(
    await screen.findByText('Incorrect email or password.'),
  ).toBeOnTheScreen();
  expect(finishLogin).not.toHaveBeenCalled();

  await fireEventAsync.changeText(
    screen.getByLabelText('Password'),
    'corrected-password',
  );
  await fireEventAsync.press(screen.getByRole('button', { name: 'Sign In' }));
  expect(auth.signInWithPassword).toHaveBeenLastCalledWith({
    email: account.email,
    password: 'corrected-password',
  });
  expect(finishLogin).toHaveBeenCalledWith({
    mode: 'supabase',
    ...account,
  });
  expect(screen.queryByText('Incorrect email or password.')).toBeNull();
});

test('account load error keeps private content hidden until retry succeeds', async () => {
  const { query, repository } = createAccountFixture();
  query.maybeSingle.mockResolvedValueOnce({ error: { code: 'network' } });

  await renderWithProviders(<Text>Account ready</Text>, {
    accountRepository: repository,
  });
  expect(
    await screen.findByText(
      'Could not open your account data. Check your connection.',
    ),
  ).toBeOnTheScreen();
  expect(screen.queryByText('Account ready')).toBeNull();

  await fireEventAsync.press(screen.getByRole('button', { name: 'Try Again' }));
  expect(await screen.findByText('Account ready')).toBeOnTheScreen();
  expect(query.eq).toHaveBeenNthCalledWith(1, 'user_id', account.userId);
  expect(query.eq).toHaveBeenNthCalledWith(2, 'user_id', account.userId);
});

function Onboarding() {
  const { state } = useApp();
  return state.onboarded ? (
    <Text>{state.profile.name}</Text>
  ) : (
    <ProfileScreen />
  );
}

test('onboarding preserves edits when saving fails and applies them on retry', async () => {
  const { client, repository } = createAccountFixture();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  client.rpc
    .mockResolvedValueOnce({ error: { code: 'network' } })
    .mockResolvedValueOnce({ data: 1 });

  await renderWithProviders(<Onboarding />, { accountRepository: repository });
  await fireEventAsync.changeText(
    await screen.findByPlaceholderText('What should we call you?'),
    'New Explorer',
  );
  await fireEventAsync.press(
    screen.getByRole('button', { name: 'Get Started' }),
  );
  expect(alert).toHaveBeenCalledWith(
    'Could Not Save',
    'Could not save account data. Check your connection and try again.',
  );
  expect(repository.state.onboarded).toBe(false);
  expect(screen.getByDisplayValue('New Explorer')).toBeOnTheScreen();

  await fireEventAsync.press(
    screen.getByRole('button', { name: 'Get Started' }),
  );
  expect(await screen.findByText('New Explorer')).toBeOnTheScreen();
  expect(client.rpc).toHaveBeenLastCalledWith(
    'save_essenza_account_state',
    expect.objectContaining({
      p_expected_user_id: account.userId,
      p_expected_revision: 0,
    }),
  );
});
