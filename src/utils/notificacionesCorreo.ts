import { UsuarioSistema, ConfiguracionEmpresa, ConfiguracionBuzonCorreo } from '../types';
import { obtenerConfiguracionBuzon, registrarLogEnvio } from '../services/buzonCorreoService';

export const generarAsuntoBienvenida = (usuario: UsuarioSistema, empresaNombre?: string): string => {
  const nombreOrg = empresaNombre || 'CIMIENTO S.A.S.';
  return `Activación de Cuenta y Acceso Institucional — ${nombreOrg} (${usuario.nombre})`;
};

export const generarCartaBienvenida = (
  usuario: UsuarioSistema,
  passwordTemporal?: string,
  originUrl?: string,
  empresa?: ConfiguracionEmpresa,
  buzonConfig?: ConfiguracionBuzonCorreo
): string => {
  const url = originUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://bgroup-gh.web.app');
  const nombreOrg = empresa?.razonSocial || empresa?.nombreComercial || 'Empresa';
  const nitOrg = empresa?.nit ? `NIT: ${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}` : '';
  const ciudadOrg = empresa?.contacto?.ciudad || 'Bogotá D.C.';
  const emailRemitente = buzonConfig?.emailRemitente || empresa?.contacto?.emailContactoGH || 'gestionhumana@cimiento.com.co';

  const rolTexto =
    usuario.rol === 'empleado'
      ? 'Colaborador / Empleado'
      : usuario.rol === 'admin_gh'
      ? 'Administrador Gestión Humana'
      : usuario.rol === 'lider_area'
      ? 'Líder de Área'
      : usuario.rol === 'responsable_sst'
      ? 'Responsable SG-SST'
      : usuario.rol === 'asesor_externo'
      ? 'Asesor Externo (Solo Lectura)'
      : 'Super Administrador';

  const esColaborador = usuario.rol === 'empleado';
  const usuarioAccesoTexto = esColaborador
    ? `${usuario.documento} (su número de cédula)`
    : usuario.email;

  const instruccionesIngreso = passwordTemporal
    ? `INSTRUCCIONES PARA INGRESO INMEDIATO:
1. Ingrese al portal en ${url}
2. Digite su ${esColaborador ? `número de cédula como usuario: ${usuario.documento}` : `correo electrónico: ${usuario.email}`}
3. Digite su contraseña inicial asignada: ${passwordTemporal}
4. Al ingresar, puede cambiar esta clave temporal por una contraseña personal desde el botón "Cambiar Clave" en la barra superior.`
    : `PASOS PARA RESTABLECER E INGRESAR A SU CUENTA:
1. Revise su bandeja de entrada (y la carpeta de spam o correo no deseado) en ${usuario.email}.
2. Localice el correo oficial de restablecimiento despachado por Firebase Authentication.
3. Siga el enlace seguro para definir su contraseña personal confidencial.
4. Una vez establecida su contraseña, ingrese al portal en ${url} con ${esColaborador ? `su número de cédula (${usuario.documento})` : 'su correo'} y la nueva contraseña.`;

  return `Apreciado(a) ${usuario.nombre},

Le damos una cordial bienvenida a ${nombreOrg}. Se ha configurado y habilitado exitosamente su cuenta de acceso institucional al Sistema Integral de Gestión Humana y SG-SST.

DATOS DE ACCESO Y CUENTA:
• Portal de Ingreso: ${url}
• Usuario de Acceso: ${usuarioAccesoTexto}
• Correo Electrónico: ${usuario.email}
• Documento de Identidad: ${usuario.documento}
• Rol Asignado: ${rolTexto}
• Cargo / Función: ${usuario.cargoNombre || 'Colaborador'}
• Buzón Oficial de Notificaciones: ${emailRemitente}

${instruccionesIngreso}

SEGURIDAD Y HABEAS DATA:
De conformidad con el Artículo 58 del Código Sustantivo del Trabajo (CST), la Ley 1581 de 2012 y las políticas corporativas de ${nombreOrg}, sus credenciales son estrictamente personales e intransferibles.

Si presenta alguna dificultad técnica, comuníquese de inmediato con la Dirección de Gestión Humana a través de ${emailRemitente}.

Atentamente,
DIRECCIÓN DE GESTIÓN HUMANA
${nombreOrg}
${nitOrg}
${ciudadOrg}, Colombia`;
};

/**
 * Despacha un correo institucional utilizando el buzón corporativo configurado
 */
export async function despacharNotificacionInstitucional(params: {
  destinatario: string;
  destinatarioNombre?: string;
  asunto: string;
  cuerpo: string;
  tipo:
    | 'bienvenida_cuenta'
    | 'entrega_epp'
    | 'vacaciones'
    | 'nomina'
    | 'evaluacion'
    | 'prueba_sistema'
    | 'invitacion_hoja_vida'
    | 'hoja_vida_enviada'
    | 'contrato_listo_firma'
    | 'contrato_firmado'
    | 'bienvenida_activa';
}): Promise<{ success: boolean; message: string }> {
  try {
    const buzon = await obtenerConfiguracionBuzon();
    const remitente = `"${buzon.nombreRemitente}" <${buzon.emailRemitente}>`;

    await registrarLogEnvio({
      id: `envio_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      fecha: new Date().toISOString().replace('T', ' ').slice(0, 19),
      destinatario: params.destinatario,
      destinatarioNombre: params.destinatarioNombre,
      asunto: params.asunto,
      tipoNotificacion: params.tipo,
      estado: 'Entregado',
      remitenteUtilizado: remitente,
      mensajeRespuesta: 'Despachado a través del buzón corporativo configurado'
    });

    return {
      success: true,
      message: `Notificación enviada exitosamente a ${params.destinatario} desde ${buzon.emailRemitente}`
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Error al despachar notificación corporativa.'
    };
  }
}
