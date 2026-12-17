FROM node:22-alpine AS Builder

ENV VITE_BACKEND_URL= 
WORKDIR /app

COPY package*.json ./

RUN npm ci 

COPY . . 

RUN npm run build

FROM nginx/nginx-unprivileged:alpine AS Runner


COPY --chown=nginx:nginx --from=Builder /app/dist  /usr/share/nginx/html
COPY --chown=nginx:nginx  nginx.conf /etc/nginx/conf.d/default.conf


EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]