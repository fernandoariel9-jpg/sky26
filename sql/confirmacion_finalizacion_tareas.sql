-- IC-Sky26: confirmación de finalización de tareas por el usuario solicitante
-- Ejecutar una sola vez sobre la base de datos después de desplegar backend y antes de habilitar el flujo.

ALTER TABLE ric01
  ADD COLUMN IF NOT EXISTS completada BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fecha_completada TIMESTAMP WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS fecha_limite_confirmacion TIMESTAMP WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS confirmacion_usuario VARCHAR(20),
  ADD COLUMN IF NOT EXISTS fecha_confirmacion TIMESTAMP WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS motivo_rechazo TEXT,
  ADD COLUMN IF NOT EXISTS tipo_finalizacion VARCHAR(30);

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS suscripcion_push TEXT;

CREATE INDEX IF NOT EXISTS idx_ric01_confirmacion_pendiente
  ON ric01 (fecha_limite_confirmacion)
  WHERE completada = TRUE AND fin = FALSE AND confirmacion_usuario = 'pendiente';
