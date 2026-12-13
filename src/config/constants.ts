/**
 * CONFIGURAÇÃO DO ADMINISTRADOR MASTER (MULTI-TENANT)
 * Substitua o valor abaixo pelo CPF real do Administrador Master (11 dígitos sem pontuação).
 * Exemplo para [INSERIR_CPF_ADMIN_AQUI]: '12345678909' (123.456.789-09 - válido matematicamente).
 */
export const MASTER_ADMIN_CPF = '12345678909';
export const MASTER_ADMIN_LOGIN = 'ADMIN';
export const MASTER_ADMIN_DEFAULT_NAME = 'Administrador Master';
export const MASTER_ADMIN_DEFAULT_PASS = 'ADMIN12345';

export const DEFAULT_COMMERCIAL_LOGIN = 'comercial';
export const DEFAULT_COMMERCIAL_NAME = 'Acesso Comercial';
export const DEFAULT_COMMERCIAL_PASS = 'comercial12345';

export const DEFAULT_HR_LOGIN = 'RH';
export const DEFAULT_HR_NAME = 'Recursos Humanos (RH)';
export const DEFAULT_HR_PASS = 'rh12345';

export const APP_COLORS = {
  primary: '#0F172A',
  accent: '#F97316',
  success: '#10B981',
  danger: '#EF4444',
  background: '#F8FAFC',
  card: '#FFFFFF',
} as const;

export const EXPIRY_WARNING_DAYS = 30;
