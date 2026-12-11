import {
  BrumeProvider,
  Button,
  Card,
  Checkbox,
  Field,
  PasswordInput,
  TextInput,
  Toaster,
  useBrume,
} from '@brume-ui/brume-react';
import type { LoginPageProps } from '@brume-ui/brume-schema';
import { Head, useForm } from '@inertiajs/react';
import { type FormEvent, useRef, useState } from 'react';
import { inertiaAdapter } from '../default-adapter';
import { useFlashToast } from '../flash';
import { useHtmlLang } from '../use-html-lang';
import { useShared } from '../use-shared';

/** Inertia component `brume/login`: its own centered layout, no AppShell. */
export function LoginPage({ status, loginField }: LoginPageProps) {
  const shared = useShared();
  useFlashToast(shared.flash);
  useHtmlLang(shared.app.locale);
  return (
    <BrumeProvider adapter={inertiaAdapter} locale={shared.app.locale}>
      <div
        data-brume=""
        className="br-root br:flex br:min-h-screen br:items-center br:justify-center br:bg-surface-canvas br:px-4 br:py-12 br:text-text"
      >
        <main className="br:w-full br:max-w-sm">
          <LoginForm
            appName={shared.app.name}
            appLogo={shared.app.logo}
            status={status}
            loginField={loginField}
          />
        </main>
      </div>
      <Toaster />
    </BrumeProvider>
  );
}

function LoginForm({
  appName,
  appLogo,
  status,
  loginField,
}: LoginPageProps & { appName: string; appLogo?: string | null }) {
  const { t } = useBrume();
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const form = useForm({ username: '', password: '', remember: false });
  // A logo that fails to load falls back to the name alone; a new url is tried again.
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const logo = appLogo && appLogo !== failedLogo ? appLogo : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    form.post(window.location.pathname, {
      onError: (errors) => {
        if (errors.username) usernameRef.current?.focus();
        else if (errors.password) passwordRef.current?.focus();
      },
      onFinish: () => form.reset('password'),
    });
  };

  return (
    <Card>
      <Head title={t('login.pageTitle')} />
      <div className="br:mb-6 br:flex br:flex-col br:gap-1">
        {logo ? (
          // Decorative: the h1 below names the app.
          <img
            src={logo}
            alt=""
            onError={() => setFailedLogo(logo)}
            className="br:mb-3 br:h-10 br:w-auto br:max-w-full br:self-start br:object-contain"
          />
        ) : null}
        <h1 className="br:text-xl br:font-bold br:text-text">{appName}</h1>
        <p className="br:text-sm br:text-text-muted">{t('login.title')}</p>
      </div>
      {status ? (
        <p
          role="status"
          className="br:mb-4 br:rounded-input br:bg-surface-canvas br:px-3 br:py-2 br:text-sm br:text-text"
        >
          {status}
        </p>
      ) : null}
      <form noValidate onSubmit={submit} className="br:flex br:flex-col br:gap-4">
        {/* The request key stays `username` whatever column the server logs in with. */}
        <Field
          label={loginField?.label ?? t('login.username')}
          error={form.errors.username}
          required
        >
          <TextInput
            ref={usernameRef}
            name="username"
            type={loginField?.type ?? 'text'}
            autoComplete={loginField?.autocomplete ?? 'username'}
            value={form.data.username}
            onChange={(e) => form.setData('username', e.target.value)}
          />
        </Field>
        <Field label={t('login.password')} error={form.errors.password} required>
          <PasswordInput
            ref={passwordRef}
            name="password"
            autoComplete="current-password"
            value={form.data.password}
            onChange={(e) => form.setData('password', e.target.value)}
          />
        </Field>
        <Checkbox
          name="remember"
          label={t('login.remember')}
          checked={form.data.remember}
          onCheckedChange={(checked) => form.setData('remember', checked)}
        />
        <Button type="submit" loading={form.processing} className="br:w-full">
          {t('login.submit')}
        </Button>
      </form>
    </Card>
  );
}
