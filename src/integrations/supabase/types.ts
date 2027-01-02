export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      chat_members: {
        Row: {
          joined_at: string
          room_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          room_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          concession_id: string
          created_at: string
          id: string
          room_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          concession_id: string
          created_at?: string
          id?: string
          room_id: string
          sender_id: string
        }
        Update: {
          body?: string
          concession_id?: string
          created_at?: string
          id?: string
          room_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_rooms: {
        Row: {
          concession_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          title?: string | null
        }
        Update: {
          concession_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_rooms_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_rooms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      compressor_service_checks: {
        Row: {
          concession_id: string
          created_at: string
          ferme_id: string
          id: string
          interval_years: number
          notes: string | null
          service_date: string
          tech_name: string | null
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          ferme_id: string
          id?: string
          interval_years?: number
          notes?: string | null
          service_date?: string
          tech_name?: string | null
        }
        Update: {
          concession_id?: string
          created_at?: string
          ferme_id?: string
          id?: string
          interval_years?: number
          notes?: string | null
          service_date?: string
          tech_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compressor_service_checks_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compressor_service_checks_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
        ]
      }
      concession_options: {
        Row: {
          concession_id: string
          envoi_mail_client: boolean
          quota_ia_jour: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          envoi_mail_client?: boolean
          quota_ia_jour?: number
          updated_at?: string
        }
        Update: {
          concession_id?: string
          envoi_mail_client?: boolean
          quota_ia_jour?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "concession_options_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: true
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      concessions: {
        Row: {
          address: string | null
          alert_days_window: number
          alert_min_count: number
          created_at: string
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          phone: string | null
          r2_prefix: string | null
          secretary_email: string | null
          statut: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          alert_days_window?: number
          alert_min_count?: number
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          phone?: string | null
          r2_prefix?: string | null
          secretary_email?: string | null
          statut?: string
        }
        Update: {
          address?: string | null
          alert_days_window?: number
          alert_min_count?: number
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          phone?: string | null
          r2_prefix?: string | null
          secretary_email?: string | null
          statut?: string
        }
        Relationships: []
      }
      dictee_usage: {
        Row: {
          appels: number
          jour: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appels?: number
          jour: string
          user_id: string
        }
        Update: {
          appels?: number
          jour?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dictee_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documents_ia_chunks: {
        Row: {
          chemin: string
          concession_id: string
          contenu: string
          created_at: string
          embedding: string | null
          id: string
          morceau: number
          nom: string
          page: number
          recherche: unknown
        }
        ComputedFields: never
        Insert: {
          chemin: string
          concession_id?: string
          contenu: string
          created_at?: string
          embedding?: string | null
          id?: string
          morceau?: number
          nom: string
          page: number
          recherche?: never
        }
        Update: {
          chemin?: string
          concession_id?: string
          contenu?: string
          created_at?: string
          embedding?: string | null
          id?: string
          morceau?: number
          nom?: string
          page?: number
          recherche?: never
        }
        Relationships: [
          {
            foreignKeyName: "documents_ia_chunks_concession_id_chemin_fkey"
            columns: ["concession_id", "chemin"]
            isOneToOne: false
            referencedRelation: "documents_ia_fichiers"
            referencedColumns: ["concession_id", "chemin"]
          },
        ]
      }
      documents_ia_fichiers: {
        Row: {
          chemin: string
          concession_id: string
          etat: string
          indexe_le: string
          morceaux: number
          nom: string
          pages: number
          taille: number
        }
        ComputedFields: never
        Insert: {
          chemin: string
          concession_id?: string
          etat?: string
          indexe_le?: string
          morceaux?: number
          nom: string
          pages?: number
          taille?: number
        }
        Update: {
          chemin?: string
          concession_id?: string
          etat?: string
          indexe_le?: string
          morceaux?: number
          nom?: string
          pages?: number
          taille?: number
        }
        Relationships: [
          {
            foreignKeyName: "documents_ia_fichiers_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      documents_ia_file: {
        Row: {
          annee_detectee: number | null
          concession_id: string
          created_at: string
          derniere_page_traitee: number
          dossier: string
          erreur_message: string | null
          etag_r2: string
          famille_doc: string
          hash_contenu: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          nb_tentatives: number
          nom_fichier: string
          pages_indexees: number
          pages_totales: number
          r2_key: string
          statut: string
          taille_octets: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annee_detectee?: number | null
          concession_id: string
          created_at?: string
          derniere_page_traitee?: number
          dossier: string
          erreur_message?: string | null
          etag_r2: string
          famille_doc: string
          hash_contenu?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          nb_tentatives?: number
          nom_fichier: string
          pages_indexees?: number
          pages_totales?: number
          r2_key: string
          statut?: string
          taille_octets: number
          updated_at?: string
        }
        Update: {
          annee_detectee?: number | null
          concession_id?: string
          created_at?: string
          derniere_page_traitee?: number
          dossier?: string
          erreur_message?: string | null
          etag_r2?: string
          famille_doc?: string
          hash_contenu?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          nb_tentatives?: number
          nom_fichier?: string
          pages_indexees?: number
          pages_totales?: number
          r2_key?: string
          statut?: string
          taille_octets?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_ia_file_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      documents_ia_pages: {
        Row: {
          concession_id: string
          created_at: string
          file_id: string
          page: number
          texte: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          file_id: string
          page: number
          texte: string
          updated_at?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          file_id?: string
          page?: number
          texte?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_ia_pages_file_id_concession_id_fkey"
            columns: ["file_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "documents_ia_file"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      documents_ia_pilotage: {
        Row: {
          concession_id: string
          created_at: string
          pause: boolean
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          pause?: boolean
          revision?: number
          updated_at?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          pause?: boolean
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_ia_pilotage_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: true
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      equipements: {
        Row: {
          category: string
          commissioning_date: string | null
          concession_id: string
          created_at: string
          ferme_id: string
          generation: string | null
          id: string
          last_kit_number: number | null
          last_maintenance_date: string | null
          last_optitraite_date: string | null
          maintenance_notes: string | null
          name: string
          next_kit_number: number | null
          next_maintenance_date: string | null
          options: string[]
          optitraite_notes: string | null
          orientation: string | null
          robot_model: string | null
          serial_number: string
          tech_notes: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          commissioning_date?: string | null
          concession_id?: string
          created_at?: string
          ferme_id: string
          generation?: string | null
          id?: string
          last_kit_number?: number | null
          last_maintenance_date?: string | null
          last_optitraite_date?: string | null
          maintenance_notes?: string | null
          name: string
          next_kit_number?: number | null
          next_maintenance_date?: string | null
          options?: string[]
          optitraite_notes?: string | null
          orientation?: string | null
          robot_model?: string | null
          serial_number?: string
          tech_notes?: string
        }
        Update: {
          category?: string
          commissioning_date?: string | null
          concession_id?: string
          created_at?: string
          ferme_id?: string
          generation?: string | null
          id?: string
          last_kit_number?: number | null
          last_maintenance_date?: string | null
          last_optitraite_date?: string | null
          maintenance_notes?: string | null
          name?: string
          next_kit_number?: number | null
          next_maintenance_date?: string | null
          options?: string[]
          optitraite_notes?: string | null
          orientation?: string | null
          robot_model?: string | null
          serial_number?: string
          tech_notes?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipements_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipements_ferme_id_concession_id_fkey"
            columns: ["ferme_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      equipment_followups: {
        Row: {
          concession_id: string
          created_at: string
          created_by_name: string
          description: string
          done_at: string | null
          done_by_name: string | null
          equipement_id: string
          id: string
          is_done: boolean
          source_intervention_id: string | null
        }
        ComputedFields: never
        Insert: {
          concession_id?: string
          created_at?: string
          created_by_name?: string
          description: string
          done_at?: string | null
          done_by_name?: string | null
          equipement_id: string
          id?: string
          is_done?: boolean
          source_intervention_id?: string | null
        }
        Update: {
          concession_id?: string
          created_at?: string
          created_by_name?: string
          description?: string
          done_at?: string | null
          done_by_name?: string | null
          equipement_id?: string
          id?: string
          is_done?: boolean
          source_intervention_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_followups_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_followups_equipement_fkey"
            columns: ["equipement_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "equipements"
            referencedColumns: ["id", "concession_id"]
          },
          {
            foreignKeyName: "equipment_followups_intervention_fkey"
            columns: ["source_intervention_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      fermes: {
        Row: {
          access_notes: string
          address: string
          categorie: string | null
          city: string
          code_client: string | null
          code_postal: string | null
          compressor_interval_years: number
          compressor_service_notes: string | null
          concession_id: string
          contact: string | null
          created_at: string
          email: string | null
          farm_options: string[]
          gate_code: string
          id: string
          ip_plan: string
          last_compressor_service_date: string | null
          last_kit_number: number | null
          last_maintenance_date: string | null
          maintenance_notes: string | null
          name: string
          next_kit_number: number | null
          next_maintenance_date: string | null
          phone: string
          phone_secondary: string
          sector: string | null
          server_ip: string
          smart_gates_count: number
          software_version: string
        }
        ComputedFields: never
        Insert: {
          access_notes?: string
          address?: string
          categorie?: string | null
          city?: string
          code_client?: string | null
          code_postal?: string | null
          compressor_interval_years?: number
          compressor_service_notes?: string | null
          concession_id?: string
          contact?: string | null
          created_at?: string
          email?: string | null
          farm_options?: string[]
          gate_code?: string
          id?: string
          ip_plan?: string
          last_compressor_service_date?: string | null
          last_kit_number?: number | null
          last_maintenance_date?: string | null
          maintenance_notes?: string | null
          name: string
          next_kit_number?: number | null
          next_maintenance_date?: string | null
          phone?: string
          phone_secondary?: string
          sector?: string | null
          server_ip?: string
          smart_gates_count?: number
          software_version?: string
        }
        Update: {
          access_notes?: string
          address?: string
          categorie?: string | null
          city?: string
          code_client?: string | null
          code_postal?: string | null
          compressor_interval_years?: number
          compressor_service_notes?: string | null
          concession_id?: string
          contact?: string | null
          created_at?: string
          email?: string | null
          farm_options?: string[]
          gate_code?: string
          id?: string
          ip_plan?: string
          last_compressor_service_date?: string | null
          last_kit_number?: number | null
          last_maintenance_date?: string | null
          maintenance_notes?: string | null
          name?: string
          next_kit_number?: number | null
          next_maintenance_date?: string | null
          phone?: string
          phone_secondary?: string
          sector?: string | null
          server_ip?: string
          smart_gates_count?: number
          software_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "fermes_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_conversations: {
        Row: {
          concession_id: string
          created_at: string
          id: string
          titre: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          id?: string
          titre: string
          updated_at?: string
          user_id: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          id?: string
          titre?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ia_conversations_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ia_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_messages: {
        Row: {
          concession_id: string
          contenu: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          sources: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          contenu: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          sources?: Json | null
          user_id: string
        }
        Update: {
          concession_id?: string
          contenu?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          sources?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ia_messages_conversation_id_user_id_concession_id_fkey"
            columns: ["conversation_id", "user_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "ia_conversations"
            referencedColumns: ["id", "user_id", "concession_id"]
          },
        ]
      }
      ia_usage: {
        Row: {
          jour: string
          questions: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          jour: string
          questions?: number
          user_id: string
        }
        Update: {
          jour?: string
          questions?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ia_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_votes: {
        Row: {
          commentaire: string | null
          concession_id: string
          created_at: string
          id: string
          message_id: string | null
          question: string
          reponse: string
          updated_at: string
          user_id: string
          vote: number
        }
        ComputedFields: never
        Insert: {
          commentaire?: string | null
          concession_id: string
          created_at?: string
          id?: string
          message_id?: string | null
          question?: string
          reponse?: string
          updated_at?: string
          user_id: string
          vote: number
        }
        Update: {
          commentaire?: string | null
          concession_id?: string
          created_at?: string
          id?: string
          message_id?: string | null
          question?: string
          reponse?: string
          updated_at?: string
          user_id?: string
          vote?: number
        }
        Relationships: [
          {
            foreignKeyName: "ia_votes_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ia_votes_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ia_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ia_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      intervention_parts: {
        Row: {
          billable_labor_minutes: number
          concession_id: string
          equipement_id: string | null
          id: string
          intervention_id: string
          is_billable: boolean | null
          is_warranty_auto: boolean
          part_name: string
          part_ref: string
          quantity: number
          to_reorder: boolean
          under_warranty: boolean
          warranty_previous_date: string | null
        }
        ComputedFields: never
        Insert: {
          billable_labor_minutes?: number
          concession_id?: string
          equipement_id?: string | null
          id?: string
          intervention_id: string
          is_billable?: boolean | null
          is_warranty_auto?: boolean
          part_name?: string
          part_ref: string
          quantity?: number
          to_reorder?: boolean
          under_warranty?: boolean
          warranty_previous_date?: string | null
        }
        Update: {
          billable_labor_minutes?: number
          concession_id?: string
          equipement_id?: string | null
          id?: string
          intervention_id?: string
          is_billable?: boolean | null
          is_warranty_auto?: boolean
          part_name?: string
          part_ref?: string
          quantity?: number
          to_reorder?: boolean
          under_warranty?: boolean
          warranty_previous_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "intervention_parts_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_parts_equipement_id_fkey"
            columns: ["equipement_id"]
            isOneToOne: false
            referencedRelation: "equipements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_parts_intervention_id_concession_id_fkey"
            columns: ["intervention_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      interventions: {
        Row: {
          concession_id: string
          created_at: string
          date: string
          duration_minutes: number | null
          end_time: string | null
          equipement_id: string | null
          equipement_ids: string[]
          ferme_id: string | null
          id: string
          is_full_billable: boolean | null
          is_on_call: boolean
          maintenance_remarks: string
          modification_envoi: string | null
          modification_revision: number | null
          modified_after_erp: boolean
          non_robot_description: string | null
          non_robot_labor_minutes: number
          non_robot_type: string | null
          other_equipment_label: string | null
          photo_urls: string[]
          preventive_visit_number: number | null
          problem_description: string
          processed_erp: boolean
          request_id: string | null
          revision_brouillon: number
          start_time: string | null
          tech_id: string | null
          tech_name: string
          type: string
          work_done: string
        }
        ComputedFields: never
        Insert: {
          concession_id?: string
          created_at?: string
          date?: string
          duration_minutes?: number | null
          end_time?: string | null
          equipement_id?: string | null
          equipement_ids?: string[]
          ferme_id?: string | null
          id?: string
          is_full_billable?: boolean | null
          is_on_call?: boolean
          maintenance_remarks?: string
          modification_envoi?: string | null
          modification_revision?: number | null
          modified_after_erp?: boolean
          non_robot_description?: string | null
          non_robot_labor_minutes?: number
          non_robot_type?: string | null
          other_equipment_label?: string | null
          photo_urls?: string[]
          preventive_visit_number?: number | null
          problem_description?: string
          processed_erp?: boolean
          request_id?: string | null
          revision_brouillon?: number
          start_time?: string | null
          tech_id?: string | null
          tech_name: string
          type: string
          work_done?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          date?: string
          duration_minutes?: number | null
          end_time?: string | null
          equipement_id?: string | null
          equipement_ids?: string[]
          ferme_id?: string | null
          id?: string
          is_full_billable?: boolean | null
          is_on_call?: boolean
          maintenance_remarks?: string
          modification_envoi?: string | null
          modification_revision?: number | null
          modified_after_erp?: boolean
          non_robot_description?: string | null
          non_robot_labor_minutes?: number
          non_robot_type?: string | null
          other_equipment_label?: string | null
          photo_urls?: string[]
          preventive_visit_number?: number | null
          problem_description?: string
          processed_erp?: boolean
          request_id?: string | null
          revision_brouillon?: number
          start_time?: string | null
          tech_id?: string | null
          tech_name?: string
          type?: string
          work_done?: string
        }
        Relationships: [
          {
            foreignKeyName: "interventions_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_equipement_id_concession_id_fkey"
            columns: ["equipement_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "equipements"
            referencedColumns: ["id", "concession_id"]
          },
          {
            foreignKeyName: "interventions_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_tech_id_concession_id_fkey"
            columns: ["tech_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      interventions_mail: {
        Row: {
          concession_id: string
          destinataire: string
          envoye_le: string
          intervention_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          destinataire: string
          envoye_le?: string
          intervention_id: string
        }
        Update: {
          concession_id?: string
          destinataire?: string
          envoye_le?: string
          intervention_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interventions_mail_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_mail_intervention_id_concession_id_fkey"
            columns: ["intervention_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      liens_documents: {
        Row: {
          categorie: string
          concession_id: string
          created_at: string
          id: string
          titre: string
          url: string
        }
        ComputedFields: never
        Insert: {
          categorie?: string
          concession_id?: string
          created_at?: string
          id?: string
          titre: string
          url: string
        }
        Update: {
          categorie?: string
          concession_id?: string
          created_at?: string
          id?: string
          titre?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "liens_documents_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_rapport_usage: {
        Row: {
          concession_id: string
          envois: number
          jour: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          envois?: number
          jour: string
        }
        Update: {
          concession_id?: string
          envois?: number
          jour?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_rapport_usage_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_entries: {
        Row: {
          concession_id: string
          created_at: string
          duration_minutes: number
          end_time: string
          entry_date: string
          ferme_name: string
          id: string
          intervention_id: string | null
          period_type: string
          reason: string
          sent_to_secretary: boolean
          start_time: string
          tech_id: string
          tech_name: string
        }
        ComputedFields: never
        Insert: {
          concession_id?: string
          created_at?: string
          duration_minutes?: number
          end_time?: string
          entry_date: string
          ferme_name?: string
          id?: string
          intervention_id?: string | null
          period_type: string
          reason?: string
          sent_to_secretary?: boolean
          start_time?: string
          tech_id: string
          tech_name?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          duration_minutes?: number
          end_time?: string
          entry_date?: string
          ferme_name?: string
          id?: string
          intervention_id?: string | null
          period_type?: string
          reason?: string
          sent_to_secretary?: boolean
          start_time?: string
          tech_id?: string
          tech_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "on_call_entries_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_entries_intervention_concession_fkey"
            columns: ["intervention_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id", "concession_id"]
          },
          {
            foreignKeyName: "on_call_entries_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_entries_tech_concession_fkey"
            columns: ["tech_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id", "concession_id"]
          },
          {
            foreignKeyName: "on_call_entries_tech_id_fkey"
            columns: ["tech_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_note_items: {
        Row: {
          assigned_at: string | null
          assigned_name: string | null
          assigned_to: string | null
          concession_id: string
          content: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          ferme_id: string | null
          ferme_name: string | null
          id: string
          is_done: boolean
          note_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          concession_id: string
          content: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          ferme_id?: string | null
          ferme_name?: string | null
          id?: string
          is_done?: boolean
          note_id: string
        }
        Update: {
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          concession_id?: string
          content?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          ferme_id?: string | null
          ferme_name?: string | null
          id?: string
          is_done?: boolean
          note_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "on_call_note_items_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_note_items_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_note_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_note_items_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_note_items_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_note_items_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "on_call_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_notes: {
        Row: {
          concession_id: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          title?: string
          updated_at?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "on_call_notes_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_overrides: {
        Row: {
          assigned: number | null
          concession_id: string
          created_at: string
          day: number
          id: string
          tech1_id: string | null
          tech1_label: string | null
          tech2_id: string | null
          tech2_label: string | null
          updated_at: string
          updated_by: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          assigned?: number | null
          concession_id?: string
          created_at?: string
          day?: number
          id?: string
          tech1_id?: string | null
          tech1_label?: string | null
          tech2_id?: string | null
          tech2_label?: string | null
          updated_at?: string
          updated_by?: string | null
          week_start: string
        }
        Update: {
          assigned?: number | null
          concession_id?: string
          created_at?: string
          day?: number
          id?: string
          tech1_id?: string | null
          tech1_label?: string | null
          tech2_id?: string | null
          tech2_label?: string | null
          updated_at?: string
          updated_by?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "on_call_overrides_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_overrides_tech1_id_fkey"
            columns: ["tech1_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_overrides_tech2_id_fkey"
            columns: ["tech2_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_relay: {
        Row: {
          alerte_cle: string | null
          alerte_delai_min: number
          alerte_envoyee_le: string | null
          concession_id: string
          macrodroid_webhook_url: string | null
          relais_dernier_nom: string | null
          relais_dernier_numero: string | null
          relais_derniere_confirmation: string | null
          releve_heure: string
          transfert_jour: string | null
          transfert_le: string | null
          transfert_nom: string | null
          transfert_par: string | null
          transfert_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alerte_cle?: string | null
          alerte_delai_min?: number
          alerte_envoyee_le?: string | null
          concession_id: string
          macrodroid_webhook_url?: string | null
          relais_dernier_nom?: string | null
          relais_dernier_numero?: string | null
          relais_derniere_confirmation?: string | null
          releve_heure?: string
          transfert_jour?: string | null
          transfert_le?: string | null
          transfert_nom?: string | null
          transfert_par?: string | null
          transfert_user_id?: string | null
          updated_at?: string
        }
        Update: {
          alerte_cle?: string | null
          alerte_delai_min?: number
          alerte_envoyee_le?: string | null
          concession_id?: string
          macrodroid_webhook_url?: string | null
          relais_dernier_nom?: string | null
          relais_dernier_numero?: string | null
          relais_derniere_confirmation?: string | null
          releve_heure?: string
          transfert_jour?: string | null
          transfert_le?: string | null
          transfert_nom?: string | null
          transfert_par?: string | null
          transfert_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "on_call_relay_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: true
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_relay_journal: {
        Row: {
          attendu_nom: string | null
          attendu_telephone: string | null
          coherent: boolean | null
          concession_id: string
          id: number
          nom: string | null
          origine: string
          recu_le: string
          statut_http: number
          telephone: string | null
        }
        ComputedFields: never
        Insert: {
          attendu_nom?: string | null
          attendu_telephone?: string | null
          coherent?: boolean | null
          concession_id: string
          id?: never
          nom?: string | null
          origine: string
          recu_le?: string
          statut_http: number
          telephone?: string | null
        }
        Update: {
          attendu_nom?: string | null
          attendu_telephone?: string | null
          coherent?: boolean | null
          concession_id?: string
          id?: never
          nom?: string | null
          origine?: string
          recu_le?: string
          statut_http?: number
          telephone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "on_call_relay_journal_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      on_call_rotation: {
        Row: {
          concession_id: string
          created_at: string
          id: string
          position: number
          reference_monday: string
          tech1_id: string | null
          tech1_label: string
          tech2_id: string | null
          tech2_label: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concession_id?: string
          created_at?: string
          id?: string
          position: number
          reference_monday: string
          tech1_id?: string | null
          tech1_label: string
          tech2_id?: string | null
          tech2_label?: string | null
          updated_at?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          id?: string
          position?: number
          reference_monday?: string
          tech1_id?: string | null
          tech1_label?: string
          tech2_id?: string | null
          tech2_label?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "on_call_rotation_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_rotation_tech1_id_fkey"
            columns: ["tech1_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "on_call_rotation_tech2_id_fkey"
            columns: ["tech2_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      optitraite_checks: {
        Row: {
          check_date: string
          concession_id: string
          created_at: string
          equipement_id: string
          ferme_id: string
          id: string
          notes: string | null
          tech_name: string | null
        }
        ComputedFields: never
        Insert: {
          check_date: string
          concession_id: string
          created_at?: string
          equipement_id: string
          ferme_id: string
          id?: string
          notes?: string | null
          tech_name?: string | null
        }
        Update: {
          check_date?: string
          concession_id?: string
          created_at?: string
          equipement_id?: string
          ferme_id?: string
          id?: string
          notes?: string | null
          tech_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "optitraite_checks_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "optitraite_checks_equipement_id_fkey"
            columns: ["equipement_id"]
            isOneToOne: false
            referencedRelation: "equipements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "optitraite_checks_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_catalog: {
        Row: {
          barcode: string
          concession_id: string
          created_at: string
          famille: string | null
          fournisseur: string | null
          id: string
          marque: string | null
          old_refs: string
          part_name: string
          part_ref: string
          prix_ht: number | null
          prix_ttc: number | null
          sous_famille: string | null
          stock: number | null
        }
        ComputedFields: never
        Insert: {
          barcode: string
          concession_id?: string
          created_at?: string
          famille?: string | null
          fournisseur?: string | null
          id?: string
          marque?: string | null
          old_refs?: string
          part_name?: string
          part_ref: string
          prix_ht?: number | null
          prix_ttc?: number | null
          sous_famille?: string | null
          stock?: number | null
        }
        Update: {
          barcode?: string
          concession_id?: string
          created_at?: string
          famille?: string | null
          fournisseur?: string | null
          id?: string
          marque?: string | null
          old_refs?: string
          part_name?: string
          part_ref?: string
          prix_ht?: number | null
          prix_ttc?: number | null
          sous_famille?: string | null
          stock?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "parts_catalog_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_to_return: {
        Row: {
          borrower_id: string | null
          borrower_name: string
          concession_id: string
          created_at: string
          ferme_id: string | null
          id: string
          intervention_id: string | null
          lender_id: string | null
          lender_name: string
          part_id: string | null
          part_name: string
          part_reference: string | null
          quantity: number
          returned_at: string | null
          returned_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          borrower_id?: string | null
          borrower_name: string
          concession_id: string
          created_at?: string
          ferme_id?: string | null
          id?: string
          intervention_id?: string | null
          lender_id?: string | null
          lender_name: string
          part_id?: string | null
          part_name: string
          part_reference?: string | null
          quantity?: number
          returned_at?: string | null
          returned_by?: string | null
          status?: string
        }
        Update: {
          borrower_id?: string | null
          borrower_name?: string
          concession_id?: string
          created_at?: string
          ferme_id?: string | null
          id?: string
          intervention_id?: string | null
          lender_id?: string | null
          lender_name?: string
          part_id?: string | null
          part_name?: string
          part_reference?: string | null
          quantity?: number
          returned_at?: string | null
          returned_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "parts_to_return_borrower_id_fkey"
            columns: ["borrower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_to_return_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_to_return_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_to_return_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_to_return_lender_id_fkey"
            columns: ["lender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_to_return_returned_by_fkey"
            columns: ["returned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_evenements: {
        Row: {
          concession_id: string
          couleur: string | null
          created_at: string
          ferme_id: string | null
          heure_debut: string | null
          heure_fin: string | null
          id: string
          jour: string
          semaine_planning: string | null
          source: string
          technicien_id: string | null
          technicien_nom: string
          titre: string
          type: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          couleur?: string | null
          created_at?: string
          ferme_id?: string | null
          heure_debut?: string | null
          heure_fin?: string | null
          id?: string
          jour: string
          semaine_planning?: string | null
          source?: string
          technicien_id?: string | null
          technicien_nom?: string
          titre: string
          type?: string
        }
        Update: {
          concession_id?: string
          couleur?: string | null
          created_at?: string
          ferme_id?: string | null
          heure_debut?: string | null
          heure_fin?: string | null
          id?: string
          jour?: string
          semaine_planning?: string | null
          source?: string
          technicien_id?: string | null
          technicien_nom?: string
          titre?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_evenements_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planning_evenements_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planning_evenements_technicien_id_fkey"
            columns: ["technicien_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_imports: {
        Row: {
          bandeaux: NonNullable<Json>
          concession_id: string
          expediteur: string | null
          importe_le: string
          nb_evenements: number
          nom_fichier: string
          objet: string | null
          origine: string
          recu_le: string
          semaine_planning: string
        }
        ComputedFields: never
        Insert: {
          bandeaux?: NonNullable<Json>
          concession_id: string
          expediteur?: string | null
          importe_le?: string
          nb_evenements?: number
          nom_fichier: string
          objet?: string | null
          origine: string
          recu_le: string
          semaine_planning: string
        }
        Update: {
          bandeaux?: NonNullable<Json>
          concession_id?: string
          expediteur?: string | null
          importe_le?: string
          nb_evenements?: number
          nom_fichier?: string
          objet?: string | null
          origine?: string
          recu_le?: string
          semaine_planning?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_imports_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_pdf_usage: {
        Row: {
          appels: number
          concession_id: string
          jour: string
        }
        ComputedFields: never
        Insert: {
          appels?: number
          concession_id: string
          jour: string
        }
        Update: {
          appels?: number
          concession_id?: string
          jour?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_pdf_usage_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          acces_onglet_conseil: boolean | null
          actif: boolean
          concession_id: string
          created_at: string
          full_name: string
          id: string
          list_color: string | null
          nav_preferences: NonNullable<Json>
          notification_prompt_shown: boolean
          peut_creer_conseil: boolean | null
          role: string | null
          telephone: string | null
          voir_valeur_pieces: boolean
        }
        ComputedFields: never
        Insert: {
          acces_onglet_conseil?: boolean | null
          actif?: boolean
          concession_id: string
          created_at?: string
          full_name?: string
          id: string
          list_color?: string | null
          nav_preferences?: NonNullable<Json>
          notification_prompt_shown?: boolean
          peut_creer_conseil?: boolean | null
          role?: string | null
          telephone?: string | null
          voir_valeur_pieces?: boolean
        }
        Update: {
          acces_onglet_conseil?: boolean | null
          actif?: boolean
          concession_id?: string
          created_at?: string
          full_name?: string
          id?: string
          list_color?: string | null
          nav_preferences?: NonNullable<Json>
          notification_prompt_shown?: boolean
          peut_creer_conseil?: boolean | null
          role?: string | null
          telephone?: string | null
          voir_valeur_pieces?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "profiles_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          concession_id: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          concession_id: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          concession_id?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      super_admins: {
        Row: {
          created_at: string
          inspected_concession_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          inspected_concession_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          inspected_concession_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "super_admins_inspected_concession_id_fkey"
            columns: ["inspected_concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          body: string
          concession_id: string
          created_at: string
          id: string
          sender_id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          concession_id: string
          created_at?: string
          id?: string
          sender_id: string
          thread_id: string
        }
        Update: {
          body?: string
          concession_id?: string
          created_at?: string
          id?: string
          sender_id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_messages_thread_id_concession_id_fkey"
            columns: ["thread_id", "concession_id"]
            isOneToOne: false
            referencedRelation: "support_threads"
            referencedColumns: ["id", "concession_id"]
          },
        ]
      }
      support_threads: {
        Row: {
          concession_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_threads_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_threads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      technical_docs: {
        Row: {
          concession_id: string
          created_at: string
          file_path: string
          file_url: string
          id: string
          required_option: string | null
          target_category: string
          target_generations: string[]
          target_model: string
          title: string
        }
        ComputedFields: never
        Insert: {
          concession_id?: string
          created_at?: string
          file_path: string
          file_url: string
          id?: string
          required_option?: string | null
          target_category?: string
          target_generations?: string[]
          target_model?: string
          title: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          file_path?: string
          file_url?: string
          id?: string
          required_option?: string | null
          target_category?: string
          target_generations?: string[]
          target_model?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "technical_docs_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
        ]
      }
      technician_pending_orders: {
        Row: {
          concession_id: string
          created_at: string
          ferme_id: string | null
          id: string
          intervention_id: string | null
          part_id: string | null
          part_key: string
          part_name: string
          part_reference: string | null
          quantity: number
          received_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          ferme_id?: string | null
          id?: string
          intervention_id?: string | null
          part_id?: string | null
          part_key: string
          part_name: string
          part_reference?: string | null
          quantity?: number
          received_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          ferme_id?: string | null
          id?: string
          intervention_id?: string | null
          part_id?: string | null
          part_key?: string
          part_name?: string
          part_reference?: string | null
          quantity?: number
          received_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "technician_pending_orders_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technician_pending_orders_ferme_id_fkey"
            columns: ["ferme_id"]
            isOneToOne: false
            referencedRelation: "fermes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technician_pending_orders_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technician_pending_orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      technician_van_stock: {
        Row: {
          concession_id: string
          id: string
          part_id: string | null
          part_key: string
          part_name: string
          part_reference: string | null
          quantity: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          id?: string
          part_id?: string | null
          part_key: string
          part_name: string
          part_reference?: string | null
          quantity?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          concession_id?: string
          id?: string
          part_id?: string | null
          part_key?: string
          part_name?: string
          part_reference?: string | null
          quantity?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "technician_van_stock_concession_id_fkey"
            columns: ["concession_id"]
            isOneToOne: false
            referencedRelation: "concessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technician_van_stock_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      appliquer_details_pieces_creation: {
        Args: { p_id: string; p_lots: Json }
        Returns: undefined
      }
      chat_acces_salon: { Args: { p_room_id: string }; Returns: boolean }
      chat_liste_conversations: {
        Args: {
          p_concession_id: string
          p_lus: Json
          p_techniciens: boolean
          p_titre_general: string
          p_user_id: string
        }
        Returns: {
          autre_id: string
          autre_nom: string
          dernier_auteur_id: string
          dernier_auteur_nom: string
          dernier_corps: string
          dernier_date: string
          non_lus: number
          salon_id: string
          type: string
        }[]
      }
      chat_peut_ajouter_membre: {
        Args: { p_room_id: string; p_user_id: string }
        Returns: boolean
      }
      cle_nom_astreinte: { Args: { nom: string }; Returns: string }
      compte_actif: { Args: Record<PropertyKey, never>; Returns: boolean }
      corriger_horaires_intervention: {
        Args: {
          p_actor: string
          p_end_time: string
          p_entries: Json
          p_id: string
          p_is_on_call: boolean
          p_reason: string
          p_start_time: string
        }
        Returns: undefined
      }
      creer_ferme_complete: {
        Args: {
          p_access_notes: string
          p_address: string
          p_city: string
          p_create_gates: boolean
          p_farm_options: string[]
          p_gate_code: string
          p_name: string
          p_phone: string
          p_phone_secondary: string
          p_robots: Json
          p_smart_gates_count: number
        }
        Returns: string
      }
      creer_ferme_equipee: {
        Args: {
          p_access_notes: string
          p_city: string
          p_create_gates: boolean
          p_farm_options: string[]
          p_name: string
          p_phone: string
          p_robots: Json
          p_smart_gates_count: number
        }
        Returns: string
      }
      creer_intervention_astreinte: {
        Args: {
          p_date: string
          p_duration_minutes: number
          p_end_time: string
          p_equipement_id: string
          p_followup: string
          p_is_on_call: boolean
          p_maintenance_remarks: string
          p_on_call_entries: Json
          p_on_call_reason: string
          p_parts: Json
          p_photo_urls: string[]
          p_problem_description: string
          p_request_id: string
          p_start_time: string
          p_tech_name: string
          p_type: string
          p_visit_number: number
          p_work_done: string
        }
        Returns: string
      }
      current_concession_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      desactiver_membre: {
        Args: { p_actor: string; p_id: string }
        Returns: undefined
      }
      desactiver_membre_remplace: {
        Args: { p_actor: string; p_id: string; p_remplacant?: string }
        Returns: undefined
      }
      dictee_consommer_appel: {
        Args: { p_jour: string; p_limite: number; p_user: string }
        Returns: number
      }
      dictee_rendre_appel: {
        Args: { p_jour: string; p_user: string }
        Returns: undefined
      }
      droit_creer_conseil: { Args: { _uid: string }; Returns: boolean }
      etat_acces: { Args: Record<PropertyKey, never>; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      ia_chercher_documents: {
        Args: {
          p_concession: string
          p_embedding?: string
          p_limite?: number
          p_prefixe: string
          p_question: string
        }
        Returns: {
          chemin: string
          contenu: string
          nom: string
          page: number
          score: number
        }[]
      }
      ia_chercher_interventions: {
        Args: {
          p_concession: string
          p_limite?: number
          p_modele?: string
          p_question: string
        }
        Returns: {
          categorie: string
          date_intervention: string
          ferme: string
          generation: string
          id: string
          modele: string
          pieces: Json
          probleme: string
          remarques: string
          score: number
          travaux: string
          type_intervention: string
        }[]
      }
      ia_consommer_question: {
        Args: { p_jour: string; p_limite: number; p_user: string }
        Returns: number
      }
      ia_file_claim: {
        Args: { p_concession: string; p_id?: string }
        Returns: Json
      }
      ia_file_control: {
        Args: { p_action: string; p_concession: string }
        Returns: number
      }
      ia_file_enqueue: {
        Args: { p_concession: string; p_lignes: Json }
        Returns: undefined
      }
      ia_file_fail: {
        Args: {
          p_concession: string
          p_id: string
          p_message: string
          p_token: string
        }
        Returns: undefined
      }
      ia_file_save: {
        Args: {
          p_concession: string
          p_id: string
          p_lignes: Json
          p_pages: number
          p_token: string
        }
        Returns: boolean
      }
      ia_rendre_question: {
        Args: { p_jour: string; p_user: string }
        Returns: undefined
      }
      infos_catalogue: {
        Args: { p_debut?: number; p_fin?: number }
        Returns: {
          fournisseur: string
          id: string
          marque: string
          part_ref: string
          prix_ht: number
          prix_ttc: number
          stock: number
        }[]
      }
      invalider_brouillon_intervention: {
        Args: { p_id: string }
        Returns: undefined
      }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      mail_rapport_consommer: {
        Args: { p_concession: string; p_jour: string; p_limite: number }
        Returns: number
      }
      mail_rapport_rendre: {
        Args: { p_concession: string; p_jour: string }
        Returns: undefined
      }
      modifier_intervention: {
        Args: {
          p_actor: string
          p_contenu_change: boolean
          p_envoi: string
          p_horaires: Json
          p_id: string
          p_pieces: Json
          p_rapport: Json
          p_revision: number
          p_suivi: Json
        }
        Returns: Json
      }
      planning_pdf_consommer: {
        Args: { p_concession: string; p_jour: string; p_limite: number }
        Returns: number
      }
      planning_pdf_rendre: {
        Args: { p_concession: string; p_jour: string }
        Returns: undefined
      }
      remplacer_planning_semaine: {
        Args: {
          p_bandeaux: Json
          p_concession: string
          p_evenements: Json
          p_expediteur: string
          p_fichier: string
          p_objet: string
          p_origine: string
          p_recu_le: string
          p_semaine: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "tech" | "secretaire" | "conseiller_performance"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "tech", "secretaire", "conseiller_performance"],
    },
  },
} as const
