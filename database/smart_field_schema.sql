--
-- PostgreSQL database dump
--

\restrict EIKToaRGwokpPtRcZzwCAyPRJfKlLMv3XU8ig642NlkPVyZtvW5aCDXVE1Jvusq

-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: attendance_type; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.attendance_type AS ENUM (
    'in',
    'out'
);


ALTER TYPE public.attendance_type OWNER TO postgres;

--
-- Name: event_severity; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.event_severity AS ENUM (
    'low',
    'medium',
    'high'
);


ALTER TYPE public.event_severity OWNER TO postgres;

--
-- Name: flagged_event_type; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.flagged_event_type AS ENUM (
    'mock_location',
    'liveness_failed',
    'outside_geofence',
    'low_score_pattern',
    'clock_drift',
    'missed_report',
    'vehicle_fault'
);


ALTER TYPE public.flagged_event_type OWNER TO postgres;

--
-- Name: user_role; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.user_role AS ENUM (
    'worker',
    'driver',
    'site_manager',
    'admin'
);


ALTER TYPE public.user_role OWNER TO postgres;

--
-- Name: validation_status; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.validation_status AS ENUM (
    'accepted',
    'flagged'
);


ALTER TYPE public.validation_status OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: attendance_records; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.attendance_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    site_id uuid NOT NULL,
    type public.attendance_type NOT NULL,
    lat double precision,
    lng double precision,
    gps_accuracy_m real,
    match_score real,
    liveness_passed boolean,
    mock_detected boolean,
    model_version text,
    device_id text,
    app_version text,
    device_time timestamp with time zone,
    server_time timestamp with time zone DEFAULT now(),
    validation_status public.validation_status NOT NULL,
    validation_note text
);


ALTER TABLE public.attendance_records OWNER TO postgres;

--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    target_type text,
    target_id uuid,
    details jsonb,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.audit_log OWNER TO postgres;

--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.audit_log_id_seq OWNER TO postgres;

--
-- Name: audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.audit_log_id_seq OWNED BY public.audit_log.id;


--
-- Name: face_embeddings; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.face_embeddings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    embedding bytea NOT NULL,
    dimension integer NOT NULL,
    model_version text NOT NULL,
    active boolean DEFAULT true,
    enrolled_at timestamp with time zone DEFAULT now(),
    enrolled_by uuid
);


ALTER TABLE public.face_embeddings OWNER TO postgres;

--
-- Name: flagged_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.flagged_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type public.flagged_event_type NOT NULL,
    related_table text,
    related_id uuid,
    severity public.event_severity NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    reviewed boolean DEFAULT false,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    note text
);


ALTER TABLE public.flagged_events OWNER TO postgres;

--
-- Name: inspection_photos; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inspection_photos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    inspection_id uuid NOT NULL,
    uploaded_by uuid,
    photo_url text NOT NULL,
    photo_type text,
    description text,
    file_size_bytes bigint,
    uploaded_at timestamp with time zone DEFAULT now(),
    CONSTRAINT inspection_photos_file_size_bytes_check CHECK ((file_size_bytes >= 0))
);


ALTER TABLE public.inspection_photos OWNER TO postgres;

--
-- Name: inspections; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inspections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    inspected_by uuid NOT NULL,
    inspection_type text NOT NULL,
    odometer_reading double precision,
    fuel_level real,
    vehicle_condition text,
    issues_found boolean DEFAULT false,
    issue_description text,
    inspection_status text DEFAULT 'passed'::text NOT NULL,
    inspected_at timestamp with time zone DEFAULT now(),
    CONSTRAINT inspections_fuel_level_check CHECK (((fuel_level >= (0)::double precision) AND (fuel_level <= (100)::double precision))),
    CONSTRAINT inspections_inspection_status_check CHECK ((inspection_status = ANY (ARRAY['passed'::text, 'failed'::text]))),
    CONSTRAINT inspections_inspection_type_check CHECK ((inspection_type = ANY (ARRAY['pre_trip'::text, 'post_trip'::text]))),
    CONSTRAINT inspections_odometer_reading_check CHECK ((odometer_reading >= (0)::double precision))
);


ALTER TABLE public.inspections OWNER TO postgres;

--
-- Name: report_attachments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.report_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_id uuid NOT NULL,
    uploaded_by uuid,
    file_name text NOT NULL,
    file_url text NOT NULL,
    file_type text,
    file_size_bytes bigint,
    uploaded_at timestamp with time zone DEFAULT now(),
    CONSTRAINT report_attachments_file_size_bytes_check CHECK ((file_size_bytes >= 0))
);


ALTER TABLE public.report_attachments OWNER TO postgres;

--
-- Name: shift_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.shift_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    site_id uuid NOT NULL,
    submitted_by uuid NOT NULL,
    shift_date date NOT NULL,
    shift_start timestamp with time zone NOT NULL,
    shift_end timestamp with time zone NOT NULL,
    workers_present integer DEFAULT 0,
    summary text,
    status text DEFAULT 'submitted'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT shift_reports_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text]))),
    CONSTRAINT shift_reports_workers_present_check CHECK ((workers_present >= 0))
);


ALTER TABLE public.shift_reports OWNER TO postgres;

--
-- Name: site_assignments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.site_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    site_id uuid NOT NULL,
    active boolean DEFAULT true,
    assigned_at timestamp with time zone DEFAULT now(),
    ended_at timestamp with time zone
);


ALTER TABLE public.site_assignments OWNER TO postgres;

--
-- Name: sites; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.sites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    center_lat double precision,
    center_lng double precision,
    radius_m integer,
    shift_start time without time zone,
    active boolean DEFAULT true,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.sites OWNER TO postgres;

--
-- Name: trip_points; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_points (
    id bigint NOT NULL,
    session_id uuid NOT NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    accuracy_m real,
    speed_kmh real,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT trip_points_accuracy_m_check CHECK ((accuracy_m >= (0)::double precision)),
    CONSTRAINT trip_points_latitude_check CHECK (((latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision))),
    CONSTRAINT trip_points_longitude_check CHECK (((longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision))),
    CONSTRAINT trip_points_speed_kmh_check CHECK ((speed_kmh >= (0)::double precision))
);


ALTER TABLE public.trip_points OWNER TO postgres;

--
-- Name: trip_points_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.trip_points_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.trip_points_id_seq OWNER TO postgres;

--
-- Name: trip_points_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.trip_points_id_seq OWNED BY public.trip_points.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name text NOT NULL,
    username text,
    password_hash text,
    role public.user_role NOT NULL,
    phone text,
    active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    job_title text
);


ALTER TABLE public.users OWNER TO postgres;

--
-- Name: vehicle_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.vehicle_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    vehicle_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    site_id uuid NOT NULL,
    started_at timestamp with time zone DEFAULT now(),
    ended_at timestamp with time zone,
    start_odometer double precision,
    end_odometer double precision,
    start_fuel_level real,
    end_fuel_level real,
    status text DEFAULT 'active'::text NOT NULL,
    notes text,
    CONSTRAINT vehicle_sessions_check CHECK (((ended_at IS NULL) OR (ended_at >= started_at))),
    CONSTRAINT vehicle_sessions_check1 CHECK (((start_odometer IS NULL) OR (end_odometer IS NULL) OR (end_odometer >= start_odometer))),
    CONSTRAINT vehicle_sessions_end_fuel_level_check CHECK (((end_fuel_level >= (0)::double precision) AND (end_fuel_level <= (100)::double precision))),
    CONSTRAINT vehicle_sessions_end_odometer_check CHECK (((end_odometer IS NULL) OR (end_odometer >= (0)::double precision))),
    CONSTRAINT vehicle_sessions_start_fuel_level_check CHECK (((start_fuel_level >= (0)::double precision) AND (start_fuel_level <= (100)::double precision))),
    CONSTRAINT vehicle_sessions_start_odometer_check CHECK (((start_odometer IS NULL) OR (start_odometer >= (0)::double precision))),
    CONSTRAINT vehicle_sessions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text])))
);


ALTER TABLE public.vehicle_sessions OWNER TO postgres;

--
-- Name: vehicles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plate_number text NOT NULL,
    vehicle_type text NOT NULL,
    brand text,
    model text,
    manufacture_year integer,
    status text DEFAULT 'available'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT vehicles_manufacture_year_check CHECK (((manufacture_year >= 1900) AND (manufacture_year <= 2100))),
    CONSTRAINT vehicles_status_check CHECK ((status = ANY (ARRAY['available'::text, 'in_use'::text, 'maintenance'::text])))
);


ALTER TABLE public.vehicles OWNER TO postgres;

--
-- Name: audit_log id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN id SET DEFAULT nextval('public.audit_log_id_seq'::regclass);


--
-- Name: trip_points id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_points ALTER COLUMN id SET DEFAULT nextval('public.trip_points_id_seq'::regclass);


--
-- Name: attendance_records attendance_records_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: face_embeddings face_embeddings_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.face_embeddings
    ADD CONSTRAINT face_embeddings_pkey PRIMARY KEY (id);


--
-- Name: flagged_events flagged_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.flagged_events
    ADD CONSTRAINT flagged_events_pkey PRIMARY KEY (id);


--
-- Name: inspection_photos inspection_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inspection_photos
    ADD CONSTRAINT inspection_photos_pkey PRIMARY KEY (id);


--
-- Name: inspections inspections_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inspections
    ADD CONSTRAINT inspections_pkey PRIMARY KEY (id);


--
-- Name: report_attachments report_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_attachments
    ADD CONSTRAINT report_attachments_pkey PRIMARY KEY (id);


--
-- Name: shift_reports shift_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shift_reports
    ADD CONSTRAINT shift_reports_pkey PRIMARY KEY (id);


--
-- Name: site_assignments site_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.site_assignments
    ADD CONSTRAINT site_assignments_pkey PRIMARY KEY (id);


--
-- Name: sites sites_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_pkey PRIMARY KEY (id);


--
-- Name: trip_points trip_points_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_points
    ADD CONSTRAINT trip_points_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: vehicle_sessions vehicle_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_sessions
    ADD CONSTRAINT vehicle_sessions_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_plate_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_plate_number_key UNIQUE (plate_number);


--
-- Name: idx_attendance_site_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_attendance_site_time ON public.attendance_records USING btree (site_id, device_time);


--
-- Name: idx_attendance_user_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_attendance_user_time ON public.attendance_records USING btree (user_id, device_time);


--
-- Name: idx_face_embeddings_user_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_face_embeddings_user_id ON public.face_embeddings USING btree (user_id);


--
-- Name: idx_trip_points_session_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_trip_points_session_time ON public.trip_points USING btree (session_id, recorded_at);


--
-- Name: unique_active_assignment_per_user; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX unique_active_assignment_per_user ON public.site_assignments USING btree (user_id) WHERE (active = true);


--
-- Name: attendance_records attendance_records_site_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_site_id_fkey FOREIGN KEY (site_id) REFERENCES public.sites(id);


--
-- Name: attendance_records attendance_records_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: audit_log audit_log_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: face_embeddings face_embeddings_enrolled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.face_embeddings
    ADD CONSTRAINT face_embeddings_enrolled_by_fkey FOREIGN KEY (enrolled_by) REFERENCES public.users(id);


--
-- Name: face_embeddings face_embeddings_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.face_embeddings
    ADD CONSTRAINT face_embeddings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: flagged_events flagged_events_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.flagged_events
    ADD CONSTRAINT flagged_events_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: inspection_photos inspection_photos_inspection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inspection_photos
    ADD CONSTRAINT inspection_photos_inspection_id_fkey FOREIGN KEY (inspection_id) REFERENCES public.inspections(id) ON DELETE CASCADE;


--
-- Name: inspection_photos inspection_photos_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inspection_photos
    ADD CONSTRAINT inspection_photos_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: inspections inspections_inspected_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inspections
    ADD CONSTRAINT inspections_inspected_by_fkey FOREIGN KEY (inspected_by) REFERENCES public.users(id);


--
-- Name: inspections inspections_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inspections
    ADD CONSTRAINT inspections_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.vehicle_sessions(id) ON DELETE CASCADE;


--
-- Name: report_attachments report_attachments_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_attachments
    ADD CONSTRAINT report_attachments_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.shift_reports(id) ON DELETE CASCADE;


--
-- Name: report_attachments report_attachments_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_attachments
    ADD CONSTRAINT report_attachments_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: shift_reports shift_reports_site_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shift_reports
    ADD CONSTRAINT shift_reports_site_id_fkey FOREIGN KEY (site_id) REFERENCES public.sites(id);


--
-- Name: shift_reports shift_reports_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shift_reports
    ADD CONSTRAINT shift_reports_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id);


--
-- Name: site_assignments site_assignments_site_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.site_assignments
    ADD CONSTRAINT site_assignments_site_id_fkey FOREIGN KEY (site_id) REFERENCES public.sites(id);


--
-- Name: site_assignments site_assignments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.site_assignments
    ADD CONSTRAINT site_assignments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: sites sites_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: trip_points trip_points_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_points
    ADD CONSTRAINT trip_points_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.vehicle_sessions(id) ON DELETE CASCADE;


--
-- Name: vehicle_sessions vehicle_sessions_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_sessions
    ADD CONSTRAINT vehicle_sessions_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.users(id);


--
-- Name: vehicle_sessions vehicle_sessions_site_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_sessions
    ADD CONSTRAINT vehicle_sessions_site_id_fkey FOREIGN KEY (site_id) REFERENCES public.sites(id);


--
-- Name: vehicle_sessions vehicle_sessions_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicle_sessions
    ADD CONSTRAINT vehicle_sessions_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id);


--
-- PostgreSQL database dump complete
--

\unrestrict EIKToaRGwokpPtRcZzwCAyPRJfKlLMv3XU8ig642NlkPVyZtvW5aCDXVE1Jvusq

