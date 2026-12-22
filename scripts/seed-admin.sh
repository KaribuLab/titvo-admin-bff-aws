#!/usr/bin/env bash
# Crea un usuario admin de la consola en la tabla de usuarios de un ambiente desplegado en AWS.
#
# Usa el mismo formato que `titvo-installer seed-admin` (user_id, email, password_hash bcrypt de
# costo 10, role, created_at, updated_at), pero sirve para cualquier ambiente, no sólo prod. El hash
# se genera con el bcryptjs del BFF, la misma librería que lo verifica en el login.
#
# Uso:
#   scripts/seed-admin.sh <ambiente> <email> [region]
#   scripts/seed-admin.sh staging admin@karibu.cl            # región por defecto: us-east-1
#   scripts/seed-admin.sh prod admin@karibu.cl us-east-2
#
# Requiere credenciales AWS de la cuenta en el entorno, `aws`, `node` y `npm ci` hecho en este repo.
# La contraseña se pide por consola sin eco: no queda en el historial ni en los argumentos.
set -euo pipefail

usage() { echo "Uso: $0 <ambiente> <email> [region]" >&2; exit 1; }

environment="${1:-}"
email="${2:-}"
[[ -n "$environment" && -n "$email" ]] || usage

# Región por defecto según el ambiente; se puede forzar con el tercer argumento.
case "$environment" in
  prod) default_region="us-east-2" ;;
  *) default_region="us-east-1" ;;
esac
region="${3:-$default_region}"

# El login busca el email tal cual (GSI EmailIndex): se guarda en minúsculas.
email="$(printf '%s' "$email" | tr '[:upper:]' '[:lower:]')"
[[ "$email" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { echo "Email inválido: $email" >&2; exit 1; }

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(dirname "$script_dir")"
[[ -d "$repo_dir/node_modules/bcryptjs" ]] || { echo "Falta bcryptjs: corre 'npm ci' en $repo_dir" >&2; exit 1; }

account="$(aws sts get-caller-identity --query Account --output text)"
table="$(aws ssm get-parameter --region "$region" \
  --name "/tvo/security-scan/${environment}/infra/dynamo/user-table-name" \
  --query Parameter.Value --output text)"
echo "Cuenta $account, región $region, ambiente $environment, tabla $table"

# No duplicar: el login toma el primer usuario que encuentra por email.
existing="$(aws dynamodb query --region "$region" --table-name "$table" --index-name EmailIndex \
  --key-condition-expression "email = :e" \
  --expression-attribute-values "{\":e\":{\"S\":\"$email\"}}" \
  --query 'Count' --output text)"
if [[ "$existing" != "0" ]]; then
  echo "Ya existe un usuario con el email $email en $table; no se crea otro." >&2
  exit 1
fi

read -rs -p "Contraseña para $email: " password; echo
read -rs -p "Repite la contraseña: " password_confirm; echo
[[ "$password" == "$password_confirm" ]] || { echo "Las contraseñas no coinciden" >&2; exit 1; }
[[ ${#password} -ge 12 ]] || { echo "La contraseña debe tener al menos 12 caracteres" >&2; exit 1; }
unset password_confirm

# La contraseña viaja a node por variable de entorno, nunca como argumento visible en `ps`.
password_hash="$(cd "$repo_dir" && PASSWORD="$password" node -e \
  'process.stdout.write(require("bcryptjs").hashSync(process.env.PASSWORD, 10))')"
unset password

user_id="$(node -e 'process.stdout.write(require("crypto").randomUUID())')"
now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# El JSON del item se arma con node para escapar bien email y hash.
item="$(USER_ID="$user_id" EMAIL="$email" HASH="$password_hash" NOW="$now" node -e '
  const e = process.env
  process.stdout.write(JSON.stringify({
    user_id: { S: e.USER_ID },
    email: { S: e.EMAIL },
    password_hash: { S: e.HASH },
    role: { S: "admin" },
    created_at: { S: e.NOW },
    updated_at: { S: e.NOW }
  }))')"
unset password_hash

aws dynamodb put-item --region "$region" --table-name "$table" \
  --condition-expression "attribute_not_exists(user_id)" \
  --item "$item"

echo "Usuario admin creado: $email (user_id $user_id)"
