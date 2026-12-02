import { useState } from 'react';
import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { GuigoIcon } from './ui';

const cleanUser = (s) => s.trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '');

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setInfo('');
    const u = cleanUser(user);
    if (!u || !pass || (mode === 'signup' && !name.trim())) return setError('Preencha todos os campos.');
    if (mode === 'signup' && !/^[a-z0-9._-]{3,}$/.test(u)) return setError('O usuário deve ter 3+ caracteres: letras, números, ponto, hífen ou _.');
    if (mode === 'signup' && pass.length < 4) return setError('Use uma senha com pelo menos 4 caracteres.');
    setLoading(true);
    try {
      if (mode === 'signup') {
        const { data: exists } = await supabase.from('app_users').select('username').eq('username', u).maybeSingle();
        if (exists) { setError(`O usuário @${u} já está em uso.`); return; }
        const { error: err } = await supabase.from('app_users').insert([{ name: name.trim(), username: u, password: pass }]);
        if (err) { setError('Não foi possível criar a conta. Tente outro usuário.'); return; }
        setInfo('Conta criada! Agora é só entrar.');
        setMode('login'); setPass(''); setName('');
        return;
      }
      const { data, error: err } = await supabase.from('app_users').select('username, name').eq('username', u).eq('password', pass).maybeSingle();
      if (err) { setError('Sem conexão com o servidor. Verifique sua internet.'); return; }
      if (!data) { setError('Usuário ou senha incorretos.'); return; }
      onLogin(data.username, data.name || data.username);
    } catch {
      setError('Sem conexão com o servidor. Verifique sua internet.');
    } finally {
      setLoading(false);
    }
  };

  const swap = () => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setInfo(''); };

  return (
    <div className={`login ${mode === 'signup' ? 'login-signup' : ''}`}>
      <div className="login-blob login-blob-1" />
      <div className="login-blob login-blob-2" />
      <form className="login-card" onSubmit={submit} noValidate>
        <div className="login-mascot"><GuigoIcon /></div>
        <h1>{mode === 'login' ? 'Oi! Bora organizar?' : 'Criar sua conta'}</h1>
        <p className="muted">{mode === 'login' ? 'Entre para ver sua planilha, contas e eventos.' : 'Leva menos de um minuto.'}</p>

        {mode === 'signup' && (
          <label className="field">
            <span className="field-label">Como quer ser chamado?</span>
            <input className="input" autoComplete="name" placeholder="Ex: Guilherme" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="field">
          <span className="field-label">Usuário</span>
          <div className="input-affix">
            <span className="affix">@</span>
            <input className="input" autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="seu.usuario" value={user} onChange={(e) => setUser(e.target.value)} />
          </div>
        </label>
        <label className="field">
          <span className="field-label">Senha</span>
          <div className="input-affix">
            <input className="input" type={showPass ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="••••••" value={pass} onChange={(e) => setPass(e.target.value)} />
            <button type="button" className="affix-btn" onClick={() => setShowPass((s) => !s)} aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}>
              {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>

        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {info && <div className="alert alert-ok">{info}</div>}

        <button className="btn btn-primary btn-lg btn-block" disabled={loading}>
          {loading && <LoaderCircle size={18} className="spin" />}
          {mode === 'login' ? 'Entrar' : 'Criar conta'}
        </button>
        <button type="button" className="btn btn-link" onClick={swap}>
          {mode === 'login' ? 'Não tem conta? Criar agora' : 'Já tenho conta — entrar'}
        </button>
      </form>
      <span className="login-foot">App Guigo · finanças, contas e agenda</span>
    </div>
  );
}
