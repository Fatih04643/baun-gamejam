import { z } from "zod";

/** Önce boşluk temizlenip küçük harfe çevrilir, SONRA e-posta biçimi doğrulanır. */
export const emailField = (message = "Geçerli bir e-posta girin.") =>
  z.string().trim().toLowerCase().max(254, message).pipe(z.email(message));
