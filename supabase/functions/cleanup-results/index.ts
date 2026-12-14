import {createClient} from 'npm:@supabase/supabase-js@2';
import {createCleanupHandler} from './handler.js';
Deno.serve(createCleanupHandler({getEnv:(name:string)=>Deno.env.get(name),createClient}));
