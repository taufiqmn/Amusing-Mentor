set client_min_messages = warning;

-- ============================ fixtures
do $$
declare u uuid; c uuid; tut uuid; stu uuid; stu2 uuid; off uuid; enr uuid; enr2 uuid;
        s1 uuid; s2 uuid; s3 uuid; asm uuid;
begin
  truncate public.activity_events, public.assessment_results, public.assessments,
           public.study_time_daily, public.session_attendance, public.schedule_rules,
           public.class_sessions, public.questions, public.reviews, public.enrollments,
           public.offerings, public.tutor_profiles, public.profiles,
           public.courses, public.universities, auth.users cascade;
  drop table if exists fx;

  insert into public.universities(slug,name,email_domains)
    values ('bracu','BRAC University','{g.bracu.ac.bd}') returning id into u;
  insert into public.courses(university_id,code,title)
    values (u,'CSE220','Data Structures') returning id into c;

  insert into auth.users(email) values ('tutor@g.bracu.ac.bd') returning id into tut;
  insert into auth.users(email) values ('stu@g.bracu.ac.bd')   returning id into stu;
  insert into auth.users(email) values ('stu2@g.bracu.ac.bd')  returning id into stu2;

  insert into public.profiles(id,email,full_name,role,university_id) values
    (tut,'tutor@g.bracu.ac.bd','Rafi Hasan','tutor',u),
    (stu,'stu@g.bracu.ac.bd','Mehjabin Chowdhury','student',u),
    (stu2,'stu2@g.bracu.ac.bd','Samira Karim','student',u);
  insert into public.tutor_profiles(user_id,display_name,university_id,rating_public,rating_count)
    values (tut,'Rafi Hasan',u,4.9,12);

  insert into public.offerings(tutor_id,course_id,price_bdt,status,format,max_students)
    values (tut,c,3400,'published','group',6) returning id into off;

  insert into public.enrollments(offering_id,student_id,status)
    values (off,stu,'trial') returning id into enr;
  insert into public.enrollments(offering_id,student_id,status)
    values (off,stu2,'active') returning id into enr2;

  insert into public.class_sessions(offering_id,starts_at,ends_at,topic) values
    (off, now()-interval '2 days', now()-interval '2 days'+interval '60 min','Linked lists')
    returning id into s1;
  insert into public.class_sessions(offering_id,starts_at,ends_at,topic) values
    (off, now()-interval '1 day',  now()-interval '1 day' +interval '60 min','Recursion')
    returning id into s2;
  insert into public.class_sessions(offering_id,starts_at,ends_at,topic) values
    (off, now(), now()+interval '60 min','Trees') returning id into s3;

  insert into public.assessments(offering_id,course_id,title,total_marks,created_by,concepts)
    values (off,c,'Recursion check',10,tut,'{recursion,pointers}') returning id into asm;

  create temp table fx(k text primary key, v uuid);
  insert into fx values ('u',u),('c',c),('tut',tut),('stu',stu),('stu2',stu2),
    ('off',off),('enr',enr),('enr2',enr2),('s1',s1),('s2',s2),('s3',s3),('asm',asm);
end $$;

-- ============================ 1. ATTENDANCE & HEARTBEATS
do $$
declare stu uuid; tut uuid; s1 uuid; s2 uuid; a public.session_attendance%rowtype; i int;
begin
  select v into stu from fx where k='stu'; select v into tut from fx where k='tut';
  select v into s1  from fx where k='s1';  select v into s2  from fx where k='s2';

  -- 10 heartbeats of 15s = 150s, below the 60%-of-60min threshold
  for i in 1..10 loop a := public.record_heartbeat(s1, stu, 15); end loop;
  perform t.eq('attendance: heartbeats accumulate', a.active_seconds, 150);
  perform t.eq('attendance: heartbeat count', a.heartbeats, 10);
  perform t.ok('attendance: not yet verified at 2.5 min', a.verified = false);

  -- top up to 40 minutes (2400s) -> over 60% of a 60-minute class
  a := public.record_heartbeat(s1, stu, 2250);
  perform t.ok('attendance: verified once past the threshold', a.verified,
               'active_seconds='||a.active_seconds);
  perform t.eq('attendance: present_minutes computed', a.present_minutes, 40);

  -- second class, full hour
  a := public.record_heartbeat(s2, stu, 3600);
  perform t.ok('attendance: second class verified', a.verified);

  -- the tutor is recorded with the tutor role automatically
  a := public.record_heartbeat(s1, tut, 3600);
  perform t.eq('attendance: tutor role detected', a.role::text, 'tutor');

  perform t.eq('attendance: one row per user per session',
    (select count(*) from public.session_attendance where session_id=s1)::int, 2);
end $$;

-- ============================ 2. STUDY TIME ROLLUP
do $$
declare stu uuid; mins int;
begin
  select fx.v into stu from fx where k='stu';
  select coalesce(sum(minutes),0) into mins from public.study_time_daily where user_id=stu;
  perform t.eq('study time: rolled up to the day table', mins, 100);  -- 40 + 60
  perform t.eq('study time: two active days',
    (select count(*) from public.study_time_daily where user_id=stu and minutes>0)::int, 2);
  perform t.ok('study chart returns weeks',
    (select count(*) from public.study_chart(stu,12)) >= 1);
  perform t.ok('study heatmap returns days',
    (select count(*) from public.study_heatmap(stu)) = 2);
end $$;

-- ============================ 3. MARKS
do $$
declare stu uuid; asm uuid; r public.assessment_results%rowtype;
begin
  select v into stu from fx where k='stu'; select v into asm from fx where k='asm';

  insert into public.assessment_results(assessment_id,user_id,attempt,score,total,
    correct_count,wrong_count,duration_seconds,concept_scores)
  values (asm,stu,1,4,10,4,6,420,'{"recursion":0.3,"pointers":0.8}') returning * into r;
  perform t.eq('marks: percent generated', r.percent, 40.00::numeric);

  insert into public.assessment_results(assessment_id,user_id,attempt,score,total,
    correct_count,wrong_count,duration_seconds,concept_scores)
  values (asm,stu,2,9,10,9,1,300,'{"recursion":0.9,"pointers":0.9}') returning * into r;
  perform t.eq('marks: second attempt scored', r.percent, 90.00::numeric);

  perform t.ok('marks: weakest concept surfaces first',
    (select concept from public.weak_concepts(stu,5) limit 1) = 'recursion',
    (select string_agg(concept||'='||mastery, ', ') from public.weak_concepts(stu,5)));
end $$;

-- ============================ 4. ACTIVITY EVENTS
do $$
declare stu uuid; tut uuid; stu2 uuid; q uuid;
begin
  select v into stu from fx where k='stu'; select v into tut from fx where k='tut';
  select v into stu2 from fx where k='stu2';

  perform t.ok('activity: trial start logged for the student',
    exists(select 1 from public.activity_events
            where user_id=stu and kind='trial_started'));
  perform t.ok('activity: the tutor is told a student joined',
    exists(select 1 from public.activity_events
            where user_id=tut and kind='enrolled'));
  perform t.ok('activity: attended class logged with minutes',
    exists(select 1 from public.activity_events
            where user_id=stu and kind='class_attended' and value_num > 0));
  perform t.ok('activity: taught class logged for the tutor',
    exists(select 1 from public.activity_events
            where user_id=tut and kind='class_taught'));
  perform t.ok('activity: quiz_taken logged',
    exists(select 1 from public.activity_events where user_id=stu and kind='quiz_taken'));
  perform t.ok('activity: quiz_passed only on the 90% attempt',
    (select count(*) from public.activity_events
       where user_id=stu and kind='quiz_passed')::int = 1);
  perform t.ok('activity: improvement between attempts logged',
    exists(select 1 from public.activity_events
            where user_id=stu and kind='quiz_improved' and value_num = 50));

  -- review both ways
  insert into public.reviews(enrollment_id,tutor_id,student_id,rating,comment)
  values ((select v from fx where k='enr'), tut, stu, 5, 'Explained recursion properly');
  perform t.ok('activity: review logged for the student',
    exists(select 1 from public.activity_events where user_id=stu and kind='review_left'));
  perform t.ok('activity: review logged for the tutor',
    exists(select 1 from public.activity_events where user_id=tut and kind='review_received'));

  -- question asked then answered
  insert into public.questions(student_id,tutor_id,offering_id,body)
  values (stu,tut,(select v from fx where k='off'),'Why does the base case matter?')
  returning id into q;
  perform t.ok('activity: question asked logged',
    exists(select 1 from public.activity_events where user_id=stu and kind='question_asked'));
  update public.questions set answer='Without it the recursion never stops.', answered_at=now()
   where id=q;
  perform t.eq('activity: answer logged for both sides',
    (select count(*) from public.activity_events where kind='question_answered')::int, 2);

  perform t.ok('activity: feed returns newest first',
    (select at from public.user_activity(stu,null,50,null) limit 1) >=
    (select at from public.user_activity(stu,null,50,null) offset 1 limit 1));
  perform t.ok('activity: feed filters by kind',
    (select count(*) from public.user_activity(stu,array['quiz_taken'],50,null))::int = 2);
end $$;

-- ============================ 5. TUTOR STATS
do $$
declare tut uuid; s record;
begin
  select v into tut from fx where k='tut';
  select * into s from public.v_tutor_stats where user_id = tut;

  perform t.eq('tutor stats: students taught', s.students_total::int, 2);
  perform t.eq('tutor stats: active students', s.students_active::int, 2);
  perform t.eq('tutor stats: classes taught', s.classes_taught::int, 1);
  perform t.eq('tutor stats: hours taught', s.hours_taught::int, 1);
  perform t.eq('tutor stats: live offerings', s.offerings_live::int, 1);
  perform t.eq('tutor stats: rating carried through', s.rating, 4.9::numeric);
  perform t.eq('tutor stats: reviews counted', s.reviews_total::int, 1);
  perform t.eq('tutor stats: questions answered', s.questions_answered::int, 1);
  perform t.ok('tutor stats: response time measured', s.avg_response_hours is not null);
end $$;

-- ============================ 6. STUDENT STATS
do $$
declare stu uuid; s record;
begin
  select v into stu from fx where k='stu';
  select * into s from public.v_student_stats where user_id = stu;

  perform t.eq('student stats: minutes studied', s.minutes_studied::int, 100);
  perform t.eq('student stats: hours studied', s.hours_studied, 1.7::numeric);
  perform t.eq('student stats: classes attended', s.classes_attended::int, 2);
  perform t.eq('student stats: attendance rate', s.attendance_rate, 100.0::numeric);
  perform t.eq('student stats: courses enrolled', s.courses_enrolled::int, 1);
  perform t.eq('student stats: mentors worked with', s.mentors_worked_with::int, 1);
  perform t.eq('student stats: quizzes taken', s.quizzes_taken::int, 2);
  perform t.eq('student stats: average mark', s.avg_mark, 65.0::numeric);
  perform t.eq('student stats: best mark', s.best_mark, 90.00::numeric);
  perform t.eq('student stats: quizzes passed', s.quizzes_passed::int, 1);
  perform t.eq('student stats: questions asked', s.questions_asked::int, 1);
  perform t.eq('student stats: reviews left', s.reviews_left::int, 1);
end $$;

-- ============================ 7. PROFILE STATS BUNDLE
do $$
declare tut uuid; stu uuid; j jsonb;
begin
  select v into tut from fx where k='tut'; select v into stu from fx where k='stu';

  j := public.profile_stats(tut);
  perform t.ok('profile_stats: tutor block present for a mentor', (j->'tutor') is not null);
  perform t.eq('profile_stats: role reported', j->>'role', 'tutor');
  perform t.eq('profile_stats: students count inside the bundle',
    (j->'tutor'->>'students_total')::int, 2);

  j := public.profile_stats(stu);
  perform t.ok('profile_stats: no tutor block for a student',
    (j->'tutor') is null or j->'tutor' = 'null'::jsonb);
  perform t.eq('profile_stats: student hours inside the bundle',
    (j->'student'->>'classes_attended')::int, 2);
end $$;

-- ============================ 8. COURSE COMPLETION
do $$
declare stu2 uuid; enr2 uuid; s record;
begin
  select v into stu2 from fx where k='stu2'; select v into enr2 from fx where k='enr2';
  update public.enrollments set status='completed', completed_at=now() where id=enr2;

  perform t.ok('completion: logged for the student',
    exists(select 1 from public.activity_events where user_id=stu2 and kind='course_completed'));
  select * into s from public.v_tutor_stats where user_id=(select v from fx where k='tut');
  perform t.eq('completion: counted in tutor stats', s.courses_completed::int, 1);
end $$;

select * from t.report();
