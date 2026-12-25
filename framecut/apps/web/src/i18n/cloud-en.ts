import type { cloudEs } from './cloud-es';

export const cloudEn: typeof cloudEs = {
  account: {
    title: 'Your account',
    open: 'Account',
    signIn: 'Sign in',
    signUp: 'Create account',
    signOut: 'Sign out',
    email: 'Email',
    password: 'Password',
    passwordHint: (min) => `At least ${min} characters.`,
    signInTitle: 'Sign in to FRAMECUT',
    signUpTitle: 'Create an account',
    optional: 'An account is optional: you can edit and export without one.',
    noAccount: 'No account yet?',
    haveAccount: 'Already have an account?',
    google: 'Continue with Google',
    or: 'or with your email',
    forgot: 'I forgot my password',
    working: 'One moment…',
    checkMailTitle: 'Check your email',
    signUpSent: (email) =>
      `If ${email} can be registered, we’ve sent a link to confirm it. If it doesn’t arrive in a few minutes, look in your spam folder. If you already had an account, sign in with it.`,
    recoverySent: (email) =>
      `If ${email} has an account, we’ve sent a link to change its password. Open it in this same browser. If it doesn’t arrive in a few minutes, look in your spam folder.`,
    resend: 'Send the confirmation link again',
    recoverTitle: 'Recover your password',
    recoverBody: 'Enter your email and we’ll send you a link to choose a new one.',
    recoverAction: 'Send link',
    newPasswordTitle: 'Choose a new password',
    newPassword: 'New password',
    savePassword: 'Save password',
    changePassword: 'Change password',
    currentPassword: 'Current password',
    passwordChanged: 'Password changed. You’ve been signed out on your other devices.',
    back: 'Back to Sign in',
    offTitle: 'FRAMECUT works without an account',
    offBody:
      'This installation has no accounts. You don’t need one: your projects are stored on your device.',
    notices: {
      confirmado: 'Email confirmed. You can now sign in.',
      contrasena: 'Password changed. You’ve been signed out on your other devices.',
      borrada: 'Your account has been deleted. The projects on this device are still here.',
    },
    warnings: {
      caducado: 'That link has expired or was already used. Request another one.',
      'otro-navegador':
        'Open the link in the same browser where you requested it, or request another one here.',
      google: 'Couldn’t sign in with Google. Try again or use your email.',
    },
    errors: {
      credentials: 'The email or password is incorrect.',
      unconfirmed: 'You still need to confirm your email with the link we sent you.',
      weakPassword:
        'Choose a longer or less common password. It must be between 8 and 72 characters.',
      samePassword: 'The new password is the same as the current one.',
      currentPassword: 'The current password is incorrect.',
      tooMany: 'Too many attempts in a row. Wait a few minutes.',
      email: 'Enter a valid email.',
      name: 'Enter a name of up to 80 characters.',
      signupClosed: 'New accounts can’t be created right now.',
      mailNotReady: 'We can’t send email to that address yet. Try again later.',
      unavailable: 'The account service isn’t responding. Your local projects still work.',
      unknown: 'That didn’t work. Try again.',
    },
  },
};
